// How fast Sushi Swaps can be sent: a measuring test, started by hand
// (`general.debug.sushiSwapPace`). As #292 measured: Swaps on separate pairs
// of unequal Tiers, each pass sent twice, which restores the Board. The ways of
// sending take turns in blocks. It never Cooks, Merges, buys or uses a Shaker.

import { errorMessage } from "@/shared/error-message";
import {
  type Board,
  boardDiff,
  slotName,
  sushiAt,
  withSushi,
} from "@/shared/sushi/board";
import { plural } from "@/shared/sushi/words";
import type { DragOptions, Game, SlotRead } from "../../../game/game";
import { isCancellation } from "../../../game/protocol";
import type { RunSave } from "../../../save/run-save";
import type { CancellationToken } from "../../../utils/cancellation-token";
import {
  type BoardRead,
  boardRequest,
  createBoardReader,
  type SlotState,
  slotPositions,
} from "./board-reader";
import { firstRead } from "./board-start";
import { SORT_GAP_MS } from "./carry-batch";
import {
  type CarriedStep,
  DROPPED_DRAGS_LIMIT,
  droppedInARow,
  type Resend,
  VERIFY_TIMEOUT_MS,
} from "./carry-out";
import { createSortCarrier } from "./carry-sort";
import { judgeTimedOutWait } from "./frozen";
import {
  openStation,
  type StationLog,
  turnMoveOff,
  turnTierVisionOn,
} from "./station";
import { createStepLog, need, onSushiTab, StationStop } from "./station-stop";
import { SUSHI_DRAG_OPTIONS } from "./sushi-station-constants";
import {
  inSeconds,
  type Pass,
  PROJECTION_TEXT,
  streaksOf,
  streakText,
  totalsLine,
  totalsOf,
} from "./swap-pace-stats";

/** Separate pairs of Slots, one Swap each in a pass. */
export const PACE_PAIRS = 12;
export const DEFAULT_PACE_BLOCKS = 10;
export const MAX_PACE_BLOCKS = 50;
/** How long `watch` waits for one Swap before it sends the next all the same. */
export const WATCH_TIMEOUT_MS = 400;
/** Between two Frames of that wait; a Windows timer makes it about 16 ms. */
export const WATCH_INTERVAL_MS = 10;
/** Plans to bring the pairs to one state before the test gives up. */
const PLANS_LIMIT = 20;

/** A gap the test may be asked for, ms, and how many of them. */
export const PACE_GAP_MIN_MS = 20;
export const PACE_GAP_MAX_MS = 400;
export const MAX_PACE_GAPS = 8;

export type SwapPair = { readonly from: number; readonly to: number };

type PaceMode =
  /** Back to back, `interval` ms after each release. */
  | { readonly name: string; readonly kind: "gap"; readonly interval: number }
  /** The next once the two Slots show this one; none sent again. */
  | { readonly name: string; readonly kind: "watch" }
  /** A whole-Board read after each, a lost one sent again: the sort's repair. */
  | { readonly name: string; readonly kind: "read each" }
  /** The sort as it is: its batch, a read, and the repair (ADR 0124). */
  | { readonly name: string; readonly kind: "sort" };

/** 27 ms is about 31 on a Windows timer, the pace of the old batch. */
const DEFAULT_GAP_MODES: readonly PaceMode[] = [
  { name: "gap 31 ms", kind: "gap", interval: SUSHI_DRAG_OPTIONS.interval },
  { name: "gap 60 ms", kind: "gap", interval: 60 },
  { name: "gap 100 ms", kind: "gap", interval: 100 },
  { name: "gap 155 ms", kind: "gap", interval: 155 },
];

/** The modes in the order they take turns; `gaps` replaces the default ones. */
export const paceModes = (gaps?: readonly number[]): readonly PaceMode[] => [
  ...(gaps?.map((interval): PaceMode => ({
    name: `gap ${interval} ms`,
    kind: "gap",
    interval,
  })) ?? DEFAULT_GAP_MODES),
  { name: "watch", kind: "watch" },
  { name: "read each", kind: "read each" },
  { name: `sort at ${SORT_GAP_MS} ms`, kind: "sort" },
];

/**
 * Up to `wanted` pairs that share no Slot, each of two Tiers read off their
 * labels that differ. Each takes from the two Tiers with the most Slots left,
 * which finds as many pairs as there are.
 */
export const pickSwapPairs = (
  states: readonly SlotState[],
  wanted = PACE_PAIRS
): SwapPair[] => {
  const byTier = new Map<number, number[]>();
  states.forEach((state, at) => {
    if (state.kind === "tier") {
      byTier.set(state.tier, [...(byTier.get(state.tier) ?? []), at]);
    }
  });
  const slots = [...byTier.values()];
  const pairs: SwapPair[] = [];
  while (pairs.length < wanted) {
    slots.sort((a, b) => b.length - a.length);
    const from = slots[0]?.shift();
    const to = slots[1]?.shift();
    if (from === undefined || to === undefined) {
      break;
    }
    pairs.push({ from, to });
  }
  return pairs;
};

/** Throws when a drag of these would be anything but a Swap on this Board. */
export const refuseUnsafePairs = (
  board: Board,
  pairs: readonly SwapPair[]
): void => {
  for (const { from, to } of pairs) {
    const a = sushiAt(board, from);
    const b = sushiAt(board, to);
    if (typeof a !== "number" || typeof b !== "number" || a === b) {
      throw new Error(
        `refused: ${slotName(from)} (${a ?? "empty"}) onto ${slotName(to)} (${b ?? "empty"}) is no Swap of two unequal Tiers; nothing of this pass was sent`
      );
    }
  }
};

export type SwapPaceRun = {
  readonly game: Game;
  readonly save: RunSave;
  readonly token: CancellationToken;
  readonly log: StationLog;
  readonly now?: () => number;
  /** Blocks of each mode. */
  readonly blocks?: number;
  /** The gaps to measure, ms, in place of the default ones. */
  readonly gaps?: readonly number[];
};

/** Measures on the open World 7 town; throws when the Board may not be as it was. */
export const runSwapPace = async (run: SwapPaceRun): Promise<void> => {
  const { game, token } = run;
  const now = run.now ?? Date.now;
  const blocks = run.blocks ?? DEFAULT_PACE_BLOCKS;
  const modes = paceModes(run.gaps);
  const { log, inItsWords } = createStepLog(run.log, "swap-pace");
  const points = slotPositions();
  const passes = new Map<string, Pass[]>();
  let hasSent = false;

  const stop = (why: string): never => {
    log("error", `stop — ${why}`);
    throw new StationStop(why);
  };

  const logTable = (): void => {
    if (passes.size === 0) {
      return;
    }
    log("info", PROJECTION_TEXT);
    for (const [mode, of] of passes) {
      log("info", `total — ${totalsLine(totalsOf(mode, of))}`);
    }
  };

  const play = async (): Promise<void> => {
    need(await openStation(game, token, log), "station");
    need(await turnMoveOff(game, log), "MOVE");
    need(await turnTierVisionOn(game, log), "Tier Vision");
    const reader = createBoardReader({
      game,
      save: run.save,
      log,
      now,
      onTimedOut: (wait) => judgeTimedOutWait(run.save, wait),
      checkScreen: () => onSushiTab(game, log),
    });
    const first = await firstRead(game, reader, log);
    if (first === null) {
      throw new StationStop("Tier Vision");
    }
    const start = first.board;
    const pairs = pickSwapPairs(first.states);
    if (pairs.length < PACE_PAIRS) {
      stop(
        `the test needs ${PACE_PAIRS} separate pairs of unequal Tiers, and the Board has ${pairs.length}; nothing was sent`
      );
    }
    const tierAt = (at: number) => sushiAt(start, at) as number;

    /** The starting Board with these pairs swapped. */
    const boardWith = (swapped: readonly boolean[]): Board =>
      withSushi(
        start,
        new Map(
          pairs.flatMap(({ from, to }, i) =>
            swapped[i] === true
              ? [[from, tierAt(to)] as const, [to, tierAt(from)] as const]
              : []
          )
        )
      );
    /** Whether each pair is swapped; null where it shows neither. */
    const shownBy = (board: Board): (boolean | null)[] =>
      pairs.map(({ from, to }) => {
        const [a, b] = [sushiAt(board, from), sushiAt(board, to)];
        return a === tierAt(from) && b === tierAt(to)
          ? false
          : a === tierAt(to) && b === tierAt(from)
            ? true
            : null;
      });
    /** As `shownBy`; stops on a Board that is not the starting one but for
     *  swapped pairs. A Slot Unreadable at the start tells nothing. */
    const statesOf = (board: Board): boolean[] => {
      const states = shownBy(board).map((s) => s === true);
      const diff = boardDiff(board, boardWith(states)).filter(
        (d) => sushiAt(start, d.position) !== "unreadable"
      );
      if (diff.length > 0) {
        stop(
          `the Board changed at ${diff.map((d) => `${slotName(d.position)} (${d.read ?? "empty"}, not ${d.predicted ?? "empty"})`).join(" ")}, which no Swap of the test explains`
        );
      }
      return states;
    };

    /**
     * A whole-Board read in which each pair shows one of its two states, or
     * the last one when the time runs out. With `after`, it also waits for the
     * pass's last Swap: the game takes the drags in the order sent, so once
     * that one shows, a Swap that does not is lost.
     */
    const look = async (after?: {
      before: BoardRead;
      swapped: boolean;
    }): Promise<BoardRead> => {
      const endsAt = now() + VERIFY_TIMEOUT_MS;
      const last = pairs.at(-1)!;
      let read =
        after === undefined
          ? await reader.read()
          : await reader.read({
              until: {
                previous: after.before.read,
                watch: [last.from, last.to],
                timeoutMs: VERIFY_TIMEOUT_MS,
              },
            });
      for (;;) {
        const shown = shownBy(read.board);
        const open = pairs.flatMap(({ from, to }, i) =>
          shown[i] === null ||
          (after !== undefined &&
            i === pairs.length - 1 &&
            shown[i] !== after.swapped)
            ? [from, to]
            : []
        );
        const left = endsAt - now();
        if (open.length === 0 || left <= 0) {
          return read;
        }
        read = await reader.read({
          until: { previous: read.read, watch: open, timeoutMs: left },
        });
      }
    };

    /** Brings the pairs to `wanted`: with a read after each Swap, or `asSort`,
     *  a batch and its repair. */
    const bringTo = async (
      wanted: readonly boolean[],
      from: BoardRead,
      how: {
        asSort?: boolean;
        onResend?: (resend: Resend) => void;
        /** The pairs each plan after the first has left. */
        onLeft?: (pairs: readonly number[]) => void;
      } = {}
    ): Promise<void> => {
      const sorting = createSortCarrier({
        game,
        reader,
        log,
        now,
        name: "sort",
        readsEach: how.asSort !== true,
        ...(how.onResend === undefined ? {} : { onResend: how.onResend }),
      });
      let read = from;
      let dropped = 0;
      /** A plan made from a misread is dropped with nothing sent. */
      let isSent = false;
      for (let plan = 0; ; plan++) {
        token.throwIfCancelled();
        const states = statesOf(read.board);
        const todo = pairs.flatMap((_, i) =>
          states[i] === wanted[i] ? [] : [i]
        );
        if (todo.length === 0) {
          return;
        }
        if (isSent) {
          how.onLeft?.(todo);
        }
        if (plan >= PLANS_LIMIT) {
          stop(
            `${PLANS_LIMIT} plans did not bring the pairs where they belong`
          );
        }
        refuseUnsafePairs(
          read.board,
          todo.map((i) => pairs[i]!)
        );
        const steps = todo.map((i): CarriedStep => {
          states[i] = wanted[i]!;
          const { from: source, to } = pairs[i]!;
          return {
            kind: "swap",
            from: source,
            to,
            prediction: boardWith(states),
          };
        });
        hasSent = true;
        const outcome = await sorting.carry(steps, read);
        isSent ||=
          outcome.kind === "done" || outcome.dropped || outcome.moves > 0;
        dropped = droppedInARow(dropped, read.board, outcome);
        read = outcome.read;
        if (outcome.kind === "mismatch") {
          log("info", outcome.line);
          if (dropped >= DROPPED_DRAGS_LIMIT) {
            stop(sorting.noneTaken(dropped));
          }
          read = await look();
        }
      }
    };

    /**
     * Whether both Slots show this Swap in time. The source reads the other
     * Tier only once the game took the release: while a sushi is held its Slot
     * is empty and the target can already read it. The target only has to have
     * lost its old Tier: its label does not read while the sushi bounces.
     */
    const seesSwap = async (
      { from, to }: SwapPair,
      before: BoardRead
    ): Promise<boolean> => {
      const endsAt = now() + WATCH_TIMEOUT_MS;
      let previous: SlotRead[] = [
        before.read.slots[from]!,
        before.read.slots[to]!,
      ];
      const wasOnTarget = sushiAt(before.board, to);
      for (;;) {
        const left = endsAt - now();
        if (left <= 0) {
          return false;
        }
        const read = await game.readSlots({
          ...boardRequest([points[from]!, points[to]!]),
          until: {
            previous,
            watch: [0, 1],
            timeoutMs: left,
            intervalMs: WATCH_INTERVAL_MS,
          },
        });
        if (
          read.slots[0]!.value === wasOnTarget &&
          read.slots[1]!.value !== wasOnTarget
        ) {
          return true;
        }
        previous = read.slots;
      }
    };

    /** A Swap that shows only after its pass was judged was no lost one. */
    const warnIfLate = (judged: readonly boolean[], board: Board): void => {
      const late = shownBy(board).flatMap((s, i) =>
        s === judged[i] ? [] : [`#${i + 1}`]
      );
      if (late.length > 0) {
        log(
          "warn",
          `Swaps ${late.join(" ")} showed only after the read that counted them as lost`
        );
      }
    };

    /** One Swap on each pair, and the read that tells which landed. */
    const pass = async (
      mode: PaceMode,
      judged?: readonly boolean[]
    ): Promise<{ pass: Pass; states: boolean[]; ranOut: number }> => {
      const before = await look();
      if (judged !== undefined) {
        warnIfLate(judged, before.board);
      }
      const wanted = statesOf(before.board).map((s) => !s);
      refuseUnsafePairs(before.board, pairs);
      const sentAt = now();
      if (mode.kind === "read each" || mode.kind === "sort") {
        const lost = new Set<number>();
        await bringTo(wanted, before, {
          asSort: mode.kind === "sort",
          onResend: (resend) => {
            if (resend.send === 2) {
              lost.add(pairs.findIndex((p) => p.from === resend.from));
            }
          },
          onLeft: (left) => {
            for (const i of left) {
              lost.add(i);
            }
          },
        });
        return {
          pass: {
            swaps: pairs.length,
            lost: [...lost].sort((a, b) => a - b),
            sendMs: now() - sentAt,
            readMs: null,
          },
          states: wanted,
          ranOut: 0,
        };
      }
      const options: DragOptions = {
        ...SUSHI_DRAG_OPTIONS,
        interval: mode.kind === "gap" ? mode.interval : 0,
      };
      let ranOut = 0;
      for (const pair of pairs) {
        token.throwIfCancelled();
        hasSent = true;
        await game.drag(points[pair.from]!, points[pair.to]!, options);
        reader.acted([pair.from, pair.to]);
        if (mode.kind === "watch" && !(await seesSwap(pair, before))) {
          ranOut++;
        }
      }
      const readAt = now();
      const after = await look({ before, swapped: wanted.at(-1)! });
      const readMs = now() - readAt;
      const states = statesOf(after.board);
      return {
        pass: {
          swaps: pairs.length,
          lost: states.flatMap((s, i) => (s === wanted[i] ? [] : [i])),
          sendMs: readAt - sentAt,
          readMs,
        },
        states,
        ranOut,
      };
    };

    const lostText = (p: Pass): string =>
      p.lost.length === 0
        ? "none"
        : p.lost
            .map(
              (i) =>
                `#${i + 1} ${slotName(pairs[i]!.from)}>${slotName(pairs[i]!.to)}`
            )
            .join(" ");

    log(
      "info",
      `${plural(blocks, "block")} of each of ${modes.length} modes, ${2 * PACE_PAIRS} Swaps a block, on the pairs ${pairs.map((p) => `${slotName(p.from)}>${slotName(p.to)}`).join(" ")}`
    );
    log(
      "info",
      "time since the game process started: unknown (only the app's Freeze check may ask the game's process, no Script)"
    );

    const count = blocks * modes.length;
    for (let n = 0; n < count; n++) {
      const mode = modes[n % modes.length]!;
      const one = await pass(mode);
      const two = await pass(mode, one.states);
      const both = [one.pass, two.pass];
      passes.set(mode.name, [...(passes.get(mode.name) ?? []), ...both]);
      const lost = both.reduce((sum, p) => sum + p.lost.length, 0);
      const ranOut = one.ranOut + two.ranOut;
      log(
        "info",
        `block ${n + 1} of ${count} — ${mode.name}: ${2 * PACE_PAIRS} Swaps sent, ${lost} lost (first pass ${lostText(one.pass)}; second pass ${lostText(two.pass)}), streaks ${streakText(both.flatMap((p) => streaksOf(p.lost)))}, sending ${both.map((p) => inSeconds(p.sendMs)).join(" + ")}, ${
          one.pass.readMs === null
            ? "reads and repairs included"
            : `final reads ${both.map((p) => inSeconds(p.readMs ?? 0)).join(" + ")}`
        }${mode.kind === "watch" ? `, the watch ran out ${ranOut} times` : ""}`
      );
      const read = await look();
      warnIfLate(two.states, read.board);
      const wrong = statesOf(read.board).filter(Boolean).length;
      if (wrong > 0) {
        await bringTo(
          pairs.map(() => false),
          read
        );
        log("info", `repaired — ${plural(wrong, "pair")} put back`);
      }
    }

    const end = statesOf((await look()).board);
    if (end.includes(true)) {
      stop(
        `the last read shows pairs still swapped: ${pairs
          .filter((_, i) => end[i])
          .map(({ from, to }) => `${slotName(from)}>${slotName(to)}`)
          .join(" ")}`
      );
    }
  };

  try {
    await play();
  } catch (error) {
    logTable();
    if (!hasSent) {
      throw inItsWords(error);
    }
    if (isCancellation(error)) {
      log(
        "warn",
        "stopped — no more input is sent, so the Board may be left changed: Organize puts it right"
      );
      throw error;
    }
    const why = inItsWords(error);
    log(
      "error",
      `${errorMessage(why)}; the starting Board is NOT restored, or not seen to be: Organize puts it right`
    );
    // In the words of that line; an error of another kind keeps its class.
    throw error instanceof StationStop ? inItsWords(error) : error;
  }
  logTable();
  log("info", "done — the starting Board is restored, seen by a last read");
};
