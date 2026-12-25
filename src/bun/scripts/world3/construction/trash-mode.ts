// The `trash` mode (#520, ADR 0062, 0065, 0081): trashes the Surplus Cogs of the
// list it is given, as far as they are still Surplus. A trashed Cog cannot be
// had back, so each needs two proofs: a Save written after the last change
// shows it in its place, and the game prints on it, in each of the three
// display modes, the number that the Save gives. In any doubt nothing goes.
//
// The page number is read right before every click, as the game can turn a page
// by itself after a click on an arrow (ADR 0084).

import { spareOf, sparePage } from "../../../../shared/construction/cog-drags";
import type { CogBoardGoal } from "../../../../shared/construction/goal";
import { placeText } from "../../../../shared/construction/place-words";
import { constructionCogs, EMPTY } from "../../../../shared/construction/rules";
import {
  isListed,
  type ListedCog,
} from "../../../../shared/construction/trash-list";
import type { CleanupGame } from "../../../game/game-run";
import { reachState } from "../../_shared/reach-state";
import type { OnExit } from "../../define-script";
import type { BoardJob, BoardRequest } from "./board-job";
import type { CogMemory, KnownCogs } from "./cog-memory";
import { isSmallCogKnown, NUMBER_MODES } from "./cog-numbers";
import { cogPoint } from "./cog-places";
import {
  CLOSE,
  PLACE_FLAGS,
  readPage,
  readSpares,
  readSwitch,
  readTab,
  TRASH,
} from "./construction-screen";
import { newerSave } from "./newer-save";
import { findPageDoubt, type Goer, pictureOf } from "./page-proof";
import {
  inConstruction,
  type ModeDeps,
  mustReadOnPage,
  openCogs,
  openSparePage,
  reachOrStop,
  showDisplay,
  withDisplay,
  wrongPage,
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

/** How often a page is turned back while its Cogs are trashed. */
const MOST_WRONG_PAGES = 3;

/** Another page shows while trash is on. */
class WrongPage extends Error {}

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

  const doubtOf = async (some: readonly Goer[]): Promise<string | null> => {
    let doubt: string | null = null;
    await withDisplay(deps, async () => {
      doubt = await findDoubt(deps, some);
    });
    return doubt;
  };
  const doubt = await doubtOf(goers);
  if (doubt !== null) {
    // The player may have moved something since that Save.
    memory.distrust(now());
    log("warn", `nothing trashed: ${doubt}`);
    return { trashed: 0, end: "doubt" };
  }

  const forget = deps.onExit((cleanup) => closeForSafety(deps, cleanup));
  let layout = known.layout;
  const isGone = ({ place }: Goer): void => {
    layout = layout.with(place, EMPTY);
    memory.knows({ save: known.save, layout }, now());
    done.trashed++;
  };
  /** With trash on: one Cog of this page, clicked only on a Frame that shows
   *  the page after its picture was seen there. */
  const trashOne = async (page: number, goer: Goer): Promise<void> => {
    const { place, cog } = goer;
    // Until it is seen gone, only a later Save tells.
    memory.distrust(now());
    await reachOrStop(deps, `trash the Cog on ${placeText(place)}`, {
      read: async () => {
        if ((await readSwitch(game, "trash")) !== "on") {
          return null;
        }
        const seen = (await readSpares(game))[spareOf(place)]!;
        const shows = await readPage(game);
        if (shows !== null && shows !== page) {
          throw new WrongPage(
            `trash the Cog on ${placeText(place)}: ${wrongPage(shows, page)}`
          );
        }
        return shows === null || seen === "other" ? null : seen;
      },
      isThere: (state) => state === "empty",
      from: pictureOf(cog),
      click: cogPoint(place),
    });
    isGone(goer);
  };
  /** Why the rest of a page may not go, after another page showed. */
  const doubtAgain = async (
    page: number,
    left: Goer[]
  ): Promise<string | null> => {
    // The last click may have done its work before the page turned.
    const spares = await mustReadOnPage(deps, page, () => readSpares(game));
    if (spares[spareOf(left[0]!.place)] === "empty") {
      isGone(left.shift()!);
    }
    const found = await doubtOf(left);
    if (found === null) {
      await openSparePage(deps, page);
    }
    return found;
  };

  try {
    // Pages turn only while trash is off, so none turns under a click. The
    // proof went forward last, so this goes back from there.
    for (const [page, onPage] of byPage(goers).reverse()) {
      const left = [...onPage];
      for (let wrong = 0; left.length > 0;) {
        await openSparePage(deps, page);
        const found = wrong === 0 ? null : await doubtAgain(page, left);
        if (found !== null) {
          memory.distrust(now());
          log("warn", `no more is trashed: ${found}`);
          forget();
          return { trashed: done.trashed, end: "doubt" };
        }
        if (left.length === 0) {
          break;
        }
        await switchTrash(deps, "on");
        try {
          while (left.length > 0) {
            await trashOne(page, left[0]!);
            left.shift();
          }
        } catch (error) {
          if (!(error instanceof WrongPage) || wrong === MOST_WRONG_PAGES) {
            throw error;
          }
          wrong++;
          log("info", `${error.message}: switch trash off and turn back`);
        }
        await switchTrash(deps, "off");
      }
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
  return { trashed: done.trashed, end: "trashed" };
};

const switchTrash = (deps: TrashingDeps, state: "on" | "off"): Promise<void> =>
  reachOrStop(deps, `switch trash ${state}`, {
    read: () => readSwitch(deps.game, "trash"),
    isThere: (is) => is === state,
    click: TRASH,
  });

/** Why one of these may not be the Cog that the Save has there; null when each
 *  of them is proven. Every other display goes back over the pages, so that
 *  none starts with the way to the first page. */
const findDoubt = async (
  deps: TrashingDeps,
  goers: readonly Goer[]
): Promise<string | null> => {
  for (const [n, mode] of NUMBER_MODES.entries()) {
    await showDisplay(deps, mode);
    // The picture of a Small cog is the same in every display.
    const pages = byPage(goers.filter(({ cog }) => n === 0 || !cog.small));
    for (const [page, onPage] of n % 2 === 0 ? pages : pages.reverse()) {
      await openSparePage(deps, page);
      const doubt = await findPageDoubt(deps, mode, onPage);
      if (doubt !== null) {
        return doubt;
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
