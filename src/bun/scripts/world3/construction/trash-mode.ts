// The `trash` mode (#520, ADR 0062, 0065): trashes the Surplus Cogs of the
// list it is given, as far as they are still Surplus. A trashed Cog cannot be
// had back, so each needs two proofs: a Save written after the last change
// shows it in its place, and the game prints on it, in each of the three
// display modes, the number that the Save gives. In any doubt nothing goes.

import {
  SPARE_PAGE,
  sparePage,
} from "../../../../shared/construction/cog-drags";
import type { CogBoardGoal } from "../../../../shared/construction/goal";
import { placeText } from "../../../../shared/construction/place-words";
import {
  constructionCogs,
  EMPTY,
  type RuleCog,
  SPARE_FROM,
} from "../../../../shared/construction/rules";
import {
  isListed,
  type ListedCog,
} from "../../../../shared/construction/trash-list";
import type { CleanupGame } from "../../../game/game-run";
import { reachState } from "../../_shared/reach-state";
import type { OnExit } from "../../define-script";
import type { BoardJob, BoardRequest } from "./board-job";
import type { CogMemory, KnownCogs } from "./cog-memory";
import {
  isPrinted,
  isSmallCog,
  isSmallCogKnown,
  NUMBER_MODES,
  spareNumber,
} from "./cog-numbers";
import { cogPoint } from "./cog-places";
import {
  CLOSE,
  PLACE_FLAGS,
  readDisplay,
  readSpares,
  readSwitch,
  readTab,
  type SpareSeen,
  TRASH,
} from "./construction-screen";
import { newerSave } from "./newer-save";
import {
  inConstruction,
  type ModeDeps,
  openCogs,
  openSparePage,
  reachOrStop,
  showDisplay,
} from "./way-in";

/** What trashing takes, with the Cogs given. */
export type TrashingDeps = ModeDeps & {
  memory: CogMemory;
  onExit: OnExit;
  /** A wait that goes on after a stop. */
  rest: (ms: number) => Promise<void>;
};

export type TrashDeps = TrashingDeps & {
  /** Plans off the Bun main thread (ADR 0014). */
  plan: (request: BoardRequest) => Promise<BoardJob>;
};

export type TrashOrder = {
  goal: CogBoardGoal;
  /** What the page showed when the button was pressed. */
  list: readonly ListedCog[];
};

export type Trashed = {
  trashed: number;
  end: "nothing to do" | "trashed" | "doubt" | "no Save";
};

/** A Cog that may go, by the place where it lies. */
export type Goer = { place: number; cog: RuleCog };

/** Something may lie over a Cog for a moment. */
const PROOF_MS = 2000;
const POLL_MS = 100;

const pictureOf = ({ kind }: RuleCog): SpareSeen =>
  kind === "jewel" || kind === "small" ? kind : "cog";

const count = (n: number): string => `${n} Cog${n === 1 ? "" : "s"}`;

const byPage = (goers: readonly Goer[]): [page: number, goers: Goer[]][] => {
  const pages = new Map<number, Goer[]>();
  for (const goer of goers) {
    const page = sparePage(goer.place)! + 1;
    pages.set(page, [...(pages.get(page) ?? []), goer]);
  }
  return [...pages].sort(([a], [b]) => a - b);
};

export const runTrash = async (
  deps: TrashDeps,
  { goal, list }: TrashOrder
): Promise<Trashed> => {
  const { log, memory, plan, save } = deps;
  if (list.length === 0) {
    log("info", "nothing to trash: the list is empty");
    return { trashed: 0, end: "nothing to do" };
  }
  const latest = save.latest();
  if (latest === null || memory.builtAt(latest) <= memory.shownFrom()) {
    log(
      "info",
      "no Save shows yet where the Cogs lie now: wait for one, at most 5 minutes"
    );
  }
  const known = await newerSave(deps);
  if (known === null) {
    log("warn", "nothing trashed: no newer Save came");
    return { trashed: 0, end: "no Save" };
  }

  const { cogs } = constructionCogs(known.save);
  const job = await plan({ known, goal, given: null });
  const surplus = new Set(job.trashable);
  const goers: Goer[] = [];
  let unreadable = 0;
  for (const listed of list) {
    const { place } = listed;
    const id = known.layout[place];
    const cog = id === undefined || id === EMPTY ? null : cogs[id];
    if (!cog || !surplus.has(place) || !isListed(listed, place, cog)) {
      continue;
    }
    if (cog.small && !isSmallCogKnown(cog)) {
      unreadable++;
    } else if (!goers.some((goer) => goer.place === place)) {
      goers.push({ place, cog });
    }
  }
  const left = list.length - goers.length - unreadable;
  if (left > 0) {
    log(
      "info",
      `${count(left)} of the list stay${left === 1 ? "s" : ""}: by the newest Save not Surplus, or not there`
    );
  }
  if (unreadable > 0) {
    log(
      "info",
      `${unreadable} Small cogs of the list stay: the app cannot tell their picture yet`
    );
  }
  if (goers.length === 0) {
    log("info", "nothing to trash");
    return { trashed: 0, end: "nothing to do" };
  }

  let result: Trashed = { trashed: 0, end: "doubt" };
  await inConstruction(deps, async (inside) => {
    result = await trash(inside, known, goers);
  });
  return result;
};

// ── With Construction open ──────────────────────────────────────────────────

/** The job, with Construction open. `done` counts also when it fails. */
export const trash = async (
  deps: TrashingDeps,
  known: KnownCogs,
  goers: readonly Goer[],
  done: { trashed: number } = { trashed: 0 }
): Promise<Trashed> => {
  const { game, log, memory, now } = deps;
  await openCogs(deps);
  await reachOrStop(deps, "switch Place Flags off", {
    read: () => readSwitch(game, "placeFlags"),
    isThere: (state) => state === "off",
    click: PLACE_FLAGS,
  });

  const shown = (await readDisplay(game)) ?? "none";
  const doubt = await findDoubt(deps, goers);
  if (doubt !== null) {
    await showDisplay(deps, shown);
    // The player may have moved something since that Save.
    memory.distrust(now());
    log("warn", `nothing trashed: ${doubt}`);
    return { trashed: 0, end: "doubt" };
  }

  const forget = deps.onExit((cleanup) => closeForSafety(deps, cleanup));
  let layout = known.layout;
  try {
    // Pages turn only while trash is off, so none turns under a click.
    for (const [page, onPage] of byPage(goers)) {
      await openSparePage(deps, page);
      await switchTrash(deps, "on");
      for (const { place, cog } of onPage) {
        const spare = (place - SPARE_FROM) % SPARE_PAGE;
        const picture = pictureOf(cog);
        // Until it is seen gone, only a later Save tells.
        memory.distrust(now());
        await reachOrStop(deps, `trash the Cog on ${placeText(place)}`, {
          read: async () => {
            if ((await readSwitch(game, "trash")) !== "on") {
              return null;
            }
            const seen = (await readSpares(game))[spare]!;
            return seen === "other" ? null : seen;
          },
          isThere: (state) => state === "empty",
          from: picture,
          click: cogPoint(place),
        });
        layout = layout.with(place, EMPTY);
        memory.knows({ save: known.save, layout }, now());
        done.trashed++;
      }
      await switchTrash(deps, "off");
    }
  } finally {
    if (done.trashed > 0) {
      log(
        "info",
        `trashed ${count(done.trashed)} of ${goers.length}, gone for good`
      );
    }
  }
  forget();
  await showDisplay(deps, shown);
  return { trashed: done.trashed, end: "trashed" };
};

const switchTrash = (deps: TrashingDeps, state: "on" | "off"): Promise<void> =>
  reachOrStop(deps, `switch trash ${state}`, {
    read: () => readSwitch(deps.game, "trash"),
    isThere: (is) => is === state,
    click: TRASH,
  });

/** Why one of these may not be the Cog that the Save has there; null when each
 *  of them is proven. */
const findDoubt = async (
  deps: TrashingDeps,
  goers: readonly Goer[]
): Promise<string | null> => {
  const { game, now, wait } = deps;
  const isProven = async (proof: () => Promise<boolean>): Promise<boolean> => {
    for (const end = now() + PROOF_MS; ;) {
      const isLast = now() >= end;
      if (await proof()) {
        return true;
      }
      if (isLast) {
        return false;
      }
      await wait(POLL_MS);
    }
  };
  for (const [n, mode] of NUMBER_MODES.entries()) {
    await showDisplay(deps, mode);
    for (const [page, onPage] of byPage(goers)) {
      const toRead = onPage.filter(({ cog }) => n === 0 || !cog.small);
      if (toRead.length === 0) {
        continue;
      }
      await openSparePage(deps, page);
      for (const { place, cog } of toRead) {
        const spare = (place - SPARE_FROM) % SPARE_PAGE;
        const isKind = await isProven(
          async () => (await readSpares(game))[spare] === pictureOf(cog)
        );
        if (!isKind) {
          return `the picture on ${placeText(place)} is not that of the Cog in the Save`;
        }
        if (cog.small) {
          if (!(await isProven(() => isSmallCog(game, place, cog)))) {
            return `the Small cog on ${placeText(place)} is not the one in the Save`;
          }
          continue;
        }
        const number = spareNumber(cog, mode);
        if (!(await isProven(() => isPrinted(game, place, number)))) {
          return `the Cog on ${placeText(place)} does not show ${number}, which the Save gives for it`;
        }
      }
    }
  }
  return null;
};

/** A stop came while trash may be on, where the player's next click could
 *  delete a Cog: closing Construction switches it off. */
const closeForSafety = async (
  { log, now, rest }: TrashingDeps,
  game: CleanupGame
): Promise<void> => {
  const { answer } = await reachState(
    { game, now, wait: rest },
    {
      read: async () => ((await readTab(game)) === null ? "closed" : "open"),
      isThere: (state) => state === "closed",
      click: CLOSE,
    }
  );
  log(
    answer === "there" ? "info" : "error",
    answer === "there"
      ? "Construction is closed, so trash is off"
      : "Construction did not close: trash may be on, so do not click a Cog"
  );
};
