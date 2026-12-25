// The `board` mode (#519, ADR 0065): lays the Cog board, the Side columns and
// the characters once, as planned. It holds the three totals on the screen
// against the rules before the first drag and after the last one, and looks at
// both places after each drag.
//
// Where the Cogs lie comes from what the app remembers, as a Save is minutes
// behind. When the screen does not agree, nothing more is moved before a newer
// Save, for which it waits once in a Run.

import type { CogDrag } from "../../../../shared/construction/cog-drags";
import { isMaker } from "../../../../shared/construction/cog-moves";
import type { CogBoardGoal } from "../../../../shared/construction/goal";
import {
  type KeptBoard,
  keepBoard,
  liesAs,
} from "../../../../shared/construction/kept-board";
import { placeText } from "../../../../shared/construction/place-words";
import {
  type CogBoard,
  type ConstructionCogs,
  constructionCogs,
  EMPTY,
  excogiaOffset,
  layCogs,
  SIDE_FROM,
} from "../../../../shared/construction/rules";
import {
  agreesWith,
  type BoardTotals,
  boardTotals,
  type Printed,
  type Total,
  TOTAL_NAMES,
  TOTALS,
} from "../../../../shared/construction/totals";
import type { ConstructionSave } from "../../../../types/construction-save";
import type { BoardLaying, TotalOff } from "../../../../types/scripts";
import type { BoardJob, BoardRequest } from "./board-job";
import type { CogMemory, KnownCogs, PendingDrag } from "./cog-memory";
import { cogPoint, type DragSeen, dragSeen, readPlaces } from "./cog-places";
import {
  NEUTRAL,
  PLACE_FLAGS,
  readCogSlots,
  readSwitch,
  readTotals,
} from "./construction-screen";
import { newerSave } from "./newer-save";
import {
  inConstruction,
  keepSparePage,
  type ModeDeps,
  mustReadOnPage,
  openCogs,
  openSparePage,
  reachOrStop,
  readOnPage,
  savedConstruction,
  showDisplay,
  switchShelf,
  TrashStaysOn,
  withDisplay,
} from "./way-in";

/** What laying takes, with the drags given. */
export type LayDeps = ModeDeps & {
  memory: CogMemory;
  /** Tells the page how it ended. */
  publish: (laying: BoardLaying) => void;
  /** Keeps the board as it lies before our first drag ever. */
  keepUntouched: (board: () => KeptBoard) => void;
};

export type BoardDeps = LayDeps & {
  /** Plans off the Bun main thread (ADR 0014). */
  plan: (request: BoardRequest) => Promise<BoardJob>;
};

export type BoardOrder = {
  goal: CogBoardGoal;
  /** Laid as it is, in place of a plan. */
  given: KeptBoard | null;
  /** The Flags are the player's. */
  flagsStay?: boolean;
};

/** How laying the board ended, when no step failed. */
export type Laid = {
  /** Drags seen to work. */
  drags: number;
  /** Drags the game lost. */
  lost: number;
  end: "nothing to do" | "laid" | "off" | "no Save";
};

/** Held for 40 ms, as few are lost as when held for longer (#466). */
const DRAG = { instant: true, holdTime: 40 } as const;
/** Longer than the longest stall measured, about 1 s (#292). */
const DRAG_SHOWS_MS = 1500;
const DRAG_SENDS = 3;
/** For a Cog's box to close after a click beside it. */
const BOX_GONE_MS = 1000;
const POLL_MS = 50;
/** The totals follow a drag at once, but the screen may stall. */
const TOTALS_SHOW_MS = 3000;

const short = (n: number): string => n.toPrecision(4);

/** Nothing more is moved before a newer Save. */
type Doubt = {
  reason: string;
  /** Where the Cogs should lie, if the screen is what is wrong. */
  expected: readonly number[];
  off: TotalOff[];
};

export class Doubtful extends Error {
  readonly doubt: Doubt;
  constructor(doubt: Doubt) {
    super(doubt.reason);
    this.doubt = doubt;
  }
}

export const runBoard = async (
  deps: BoardDeps,
  order: BoardOrder
): Promise<Laid> => {
  const { log, memory, now, plan, publish, save } = deps;
  const done = { drags: 0, lost: 0 };
  const saved = savedConstruction(deps);
  if (saved === null) {
    return { ...done, end: "no Save" };
  }

  let hasWaited = false;
  /** A Run waits for one once. */
  const newer = (): Promise<KnownCogs | null> => {
    hasWaited = true;
    return newerSave(deps);
  };

  if (memory.pending() !== null) {
    log("info", "see what came of the last drag of the Run before");
    await inConstruction(deps, settle);
  }
  const latest = save.latest();
  let known = memory.now(saved, latest === null ? 0 : memory.builtAt(latest));
  if (known === null) {
    log(
      "info",
      "where the Cogs lie is not known: wait for a newer Save, at most 5 minutes"
    );
    known = await newer();
  }
  if (known === null) {
    log("warn", "no Cog moved: no newer Save came");
    return { ...done, end: "no Save" };
  }

  for (;;) {
    const job = await plan({ known, ...order });
    if (job.missing > 0) {
      log("warn", `${job.missing} Cogs of the given board are gone`);
    }
    if (job.staying > 0) {
      log(
        "info",
        `${job.staying} characters stay where they are: no Spare place is free for them to go through`
      );
    }
    if (job.drags.length === 0) {
      log(
        "info",
        done.drags > 0
          ? "every Cog lies where the plan wants it"
          : "nothing to do: the Cog board is good as it is"
      );
      return { ...done, end: done.drags > 0 ? "laid" : "nothing to do" };
    }
    log(
      "info",
      `lay the Cog board: ${job.drags.length} drags${job.gain === null ? "" : `, ${(100 * job.gain).toFixed(1)}% for the goal`}`
    );
    const from: KnownCogs = known;
    try {
      await inConstruction(deps, (inside) => lay(inside, from, job, done), {
        // The screen is left in order first, then the Save decides.
        isExpected: (error) => error instanceof Doubtful,
      });
      publish({ at: now(), drags: done.drags, off: [] });
      return { ...done, end: "laid" };
    } catch (error) {
      if (!(error instanceof Doubtful)) {
        throw error;
      }
      const { doubt } = error;
      if (doubt.off.length > 0) {
        publish({ at: now(), drags: done.drags, off: doubt.off });
      }
      if (hasWaited) {
        log("warn", `${doubt.reason}, after a newer Save: no Cog is moved`);
        return { ...done, end: "off" };
      }
      log(
        "warn",
        `${doubt.reason}: wait for a Save written after it, at most 5 minutes`
      );
      known = await newer();
      if (known === null) {
        log("warn", "no newer Save came: the Cogs stay as they are");
        return { ...done, end: "off" };
      }
      if (liesAs(from.save, doubt.expected, known.save)) {
        if (doubt.off.length > 0) {
          log(
            "warn",
            "the Save shows every Cog where it should lie, so the formula is off: the board stays"
          );
          return { ...done, end: "off" };
        }
      } else {
        log("info", "the Save shows Cogs elsewhere: plan again from it");
      }
    }
  }
};

// ── With Construction open ──────────────────────────────────────────────────

/** What a Cog's printed build rate goes by on a place; null where none is
 *  printed. */
const printedAt = (
  board: CogBoard,
  { cogs }: ConstructionCogs,
  place: number
): number | null => {
  const id = board.layout[place]!;
  const cog = id === EMPTY ? null : cogs[id];
  return !cog || cog.small || isMaker(place) || place >= SIDE_FROM
    ? null
    : cog.own.buildRate * (1 + board.boostsAt(place).buildRate / 100);
};

/** Whether two numbers are surely printed in different ways: the game cuts
 *  them to three digits or more. */
const isOtherNumber = (a: number | null, b: number | null): boolean =>
  a === null || b === null
    ? a !== b
    : Math.floor(a) !== Math.floor(b) &&
      Math.abs(a - b) > 0.011 * Math.max(a, b);

/** The Cog slots with a Flag, whose labels lie over places. */
const flagsInView = async (
  { game }: ModeDeps,
  { board, sideColumns }: ConstructionSave
): Promise<number[]> => {
  const slots = [...board, ...sideColumns]
    .filter(({ open }) => open !== true)
    .map(({ slot }) => slot);
  if (slots.length === 0) {
    return [];
  }
  const states = await readCogSlots(game, slots);
  // One that does not read may have a Flag.
  return slots.filter((_, i) => states[i] !== "locked" && states[i] !== "open");
};

/** Brings both places of a drag in view. */
const showPlaces = async (
  deps: ModeDeps,
  { shelfOpen, page }: CogDrag
): Promise<void> => {
  await switchShelf(deps, shelfOpen ? "open" : "shut");
  if (page !== null) {
    await openSparePage(deps, page + 1);
  }
};

const lookAt = (
  { game }: ModeDeps,
  { from, to }: CogDrag,
  expected: PendingDrag["expected"]
) => readPlaces(game, [from, to], expected);

/** What the drag did, seen on its page; "other" while that does not read. */
const seenOf = async (
  deps: ModeDeps,
  step: CogDrag,
  before: PendingDrag["before"],
  expected: PendingDrag["expected"]
): Promise<DragSeen> => {
  const look = () => lookAt(deps, step, expected);
  const after =
    step.page === null
      ? await look()
      : await readOnPage(deps, step.page + 1, look);
  return after === null ? "other" : dragSeen(before, after, expected);
};

/** What a drag did, once no box of a Cog lies over its places any more. */
const lookPastBox = async (
  deps: ModeDeps,
  step: CogDrag,
  before: PendingDrag["before"],
  expected: PendingDrag["expected"]
): Promise<DragSeen> => {
  const { now, wait } = deps;
  for (const end = now() + BOX_GONE_MS; ;) {
    const isLast = now() >= end;
    const seen = await seenOf(deps, step, before, expected);
    if (seen !== "other" || isLast) {
      return seen;
    }
    await wait(POLL_MS);
  }
};

/** A stop came between a drag and its look. */
const settle = async (deps: LayDeps): Promise<void> => {
  const { game, log, memory, now } = deps;
  const { drag, before, expected } = memory.pending()!;
  await openCogs(deps);
  await withDisplay(deps, async () => {
    await showDisplay(deps, "buildRate");
    await showPlaces(deps, drag);
    // The box that a lost drag opens stays while Construction does.
    await game.click(NEUTRAL);
    const seen = await lookPastBox(deps, drag, before, expected);
    memory.saw(
      seen === "landed" ? true : seen === "unchanged" ? false : null,
      now()
    );
    log(
      "info",
      seen === "landed"
        ? "it landed"
        : seen === "unchanged"
          ? "it did nothing"
          : "that cannot be told"
    );
    await switchShelf(deps, "shut");
  });
};

/** The job, with Construction open: these drags, from where the Cogs lie. */
export const lay = async (
  deps: LayDeps,
  start: KnownCogs,
  job: Pick<BoardJob, "drags">,
  done: { drags: number; lost: number }
): Promise<void> => {
  const { game, log, memory, now, wait } = deps;
  const account = constructionCogs(start.save);
  let known = start;

  const totalsOf = (layout: readonly number[]): BoardTotals => {
    const totals = boardTotals(start.save, account, layout);
    if ("unknown" in totals) {
      throw new Error(
        `check the totals: the Save does not say ${totals.unknown}`
      );
    }
    return totals;
  };

  /** Reads the totals until they agree with the rules, or time is over. */
  const checkTotals = async (when: string): Promise<BoardTotals> => {
    const rules = totalsOf(known.layout);
    let screen: Record<Total, Printed> | null = null;
    for (const end = now() + TOTALS_SHOW_MS; ;) {
      const isLast = now() >= end;
      screen = (await readTotals(game)) ?? screen;
      const off =
        screen === null
          ? []
          : TOTALS.filter((total) => !agreesWith(rules[total], screen![total]));
      if (screen !== null && off.length === 0) {
        return rules;
      }
      if (isLast) {
        if (screen === null) {
          throw new Error(`check the totals ${when}: they do not read`);
        }
        memory.distrust(now());
        throw new Doubtful({
          reason: `the totals ${when} are not the expected ones: ${off
            .map(
              (total) =>
                `${TOTAL_NAMES[total]} ${short(screen![total].to)} on the screen, ${short(rules[total])} by the rules`
            )
            .join("; ")}`,
          expected: known.layout,
          off: off.map((total) => ({
            total,
            screen: screen![total].to,
            rules: rules[total],
          })),
        });
      }
      await wait(POLL_MS);
    }
  };

  const isPiece = (id: number): boolean =>
    id !== EMPTY && excogiaOffset(account.cogs[id] ?? null) !== null;

  // ── Drags ────────────────────────────────────────────────────────────────

  const drag = async (
    step: CogDrag,
    board: CogBoard,
    flags: readonly number[],
    nth: number
  ): Promise<void> => {
    const { from, to } = step;
    const tell = (what: string) =>
      log(
        "info",
        `drag ${nth} of ${job.drags.length}, ${placeText(from)} to ${placeText(to)}: ${what}`
      );
    await showPlaces(deps, step);
    const numbers = () =>
      [printedAt(board, account, from), printedAt(board, account, to)] as const;
    const were = numbers();
    board.swap(from, to);
    const are = numbers();
    const expected: PendingDrag["expected"] = {
      numbers: [isOtherNumber(were[0], are[0]), isOtherNumber(were[1], are[1])],
      redrawn: isPiece(step.cog) || isPiece(step.other),
      isSmall: account.cogs[step.cog]?.small != null,
      flags,
    };
    const look = () => lookAt(deps, step, expected);
    const page = step.page === null ? null : step.page + 1;
    const before =
      page === null ? await look() : await mustReadOnPage(deps, page, look);
    // Nothing can show, so it is sent once and taken as landed: a second one
    // would undo the first. The totals and the next Save tell.
    const isAlike = dragSeen(before, before, expected) === "alike";

    for (let sends = 1; ; sends++) {
      // With trash on, a drag that a stall swallows deletes the Cog.
      if ((await readSwitch(game, "trash")) !== "off") {
        throw new TrashStaysOn("drag a Cog: trash does not read off");
      }
      if (page !== null) {
        await keepSparePage(deps, page);
      }
      memory.sends(known, { drag: step, before, expected }, now());
      await game.drag(cogPoint(from), cogPoint(to), DRAG);
      let seen = await seenOf(deps, step, before, expected);
      for (
        const end = now() + DRAG_SHOWS_MS;
        !isAlike && seen !== "landed" && now() < end;
      ) {
        await wait(POLL_MS);
        seen = await seenOf(deps, step, before, expected);
      }
      if (seen !== "landed") {
        // Lost in a stall, it may have been a click on its end point (ADR
        // 0070), and then that Cog's box lies over the places beside it.
        await game.click(NEUTRAL);
        seen = await lookPastBox(deps, step, before, expected);
      }
      if (seen === "landed" || isAlike) {
        tell(
          isAlike
            ? "sent, but the two places look alike, so it cannot be seen"
            : "landed"
        );
        known = memory.saw(true, now())!;
        done.drags++;
        return;
      }
      done.lost++;
      const name = `the drag from ${placeText(from)} to ${placeText(to)}`;
      if (seen === "unchanged") {
        memory.saw(false, now());
        if (sends < DRAG_SENDS) {
          tell("did nothing, sent again");
          continue;
        }
        throw new Doubtful({
          reason: `${name} did nothing ${DRAG_SENDS} times`,
          expected: known.layout,
          off: [],
        });
      }
      memory.saw(null, now());
      throw new Doubtful({
        reason: `what ${name} did cannot be told`,
        expected: known.layout,
        off: [],
      });
    }
  };

  // ── The job ──────────────────────────────────────────────────────────────

  // Before anything is clicked: without the totals no Cog may move, and a
  // board is laid whole or not at all.
  totalsOf(known.layout);
  await deps.keepOff?.(
    job.drags.flatMap(({ from, to }) => [cogPoint(from), cogPoint(to)])
  );
  await openCogs(deps);
  await reachOrStop(deps, "switch Place Flags off", {
    read: () => readSwitch(game, "placeFlags"),
    isThere: (state) => state === "off",
    click: PLACE_FLAGS,
  });
  const before = await checkTotals("before the first drag");
  const flags = await flagsInView(deps, start.save);
  await withDisplay(deps, async () => {
    await showDisplay(deps, "buildRate");
    deps.keepUntouched(() => keepBoard(start.save, start.layout));
    const board = layCogs(account, start.layout);
    for (const [i, step] of job.drags.entries()) {
      await drag(step, board, flags, i + 1);
    }
    await switchShelf(deps, "shut");
  });
  const after = await checkTotals("after the last drag");
  log(
    "info",
    `the Cog board is laid: ${TOTALS.map(
      (total) =>
        `${TOTAL_NAMES[total]} ${short(after[total])}, ${short(before[total])} before`
    ).join("; ")}`
  );
};
