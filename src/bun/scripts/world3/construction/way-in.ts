// The way to the Construction screen and out again (ADR 0064): CODEX, Quick
// Ref, Construction, from any map. For every mode of the Construction Script.

import { parseConstructionSave } from "../../../../parsers/construction-save";
import { errorMessage } from "../../../../shared/error-message";
import type { ConstructionSave } from "../../../../types/construction-save";
import type { Game, Point } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { endsHere } from "../../_shared/away/go-away";
import { keepOffGiftBar, type OffGiftBar } from "../../_shared/gift-bar";
import {
  type ReachDeps,
  type ReachState,
  reachState,
} from "../../_shared/reach-state";
import type { CogMemory } from "./cog-memory";
import {
  CLOSE,
  type ConstructionTab,
  DISPLAY_SWITCH,
  type DisplayMode,
  PAGE_ARROWS,
  readDisplay,
  readPage,
  readPageSeen,
  readSwitch,
  readTab,
  SHELF,
  TAB_POINTS,
  TRASH,
} from "./construction-screen";

export type ConstructionLog = (
  level: "info" | "warn" | "error",
  msg: string
) => void;

export type ScreenDeps = ReachDeps & {
  game: Game;
  log: ConstructionLog;
  /** Closes the message from Lava, if there is one. */
  closeMessage: () => Promise<void>;
  /** Closes whatever panel is open. */
  closePanels: () => Promise<void>;
  /** Fails when one of these points is under the daily gift bar. */
  keepOff?: OffGiftBar["keepOff"];
};

export type ModeDeps = ScreenDeps & { save: RunSave };

/** The buttons of the bottom bar. ATTACKS puts the attacks over CODEX while
 *  it is open. */
export const BOTTOM_BAR = {
  codex: { image: "ui/codex" },
  attacks: { image: "ui/attacks/attacks" },
} as const;
/** The Quick Ref tab of the open Codex, and what is only on that tab. */
export const QUICK_REF_TAB = { image: "ui/codex/quik-ref" } as const;
export const QUICK_REF_PAGE = {
  image: "ui/codex/quik-ref/storage/storage",
} as const;
/** Construction's button on the Quick Ref tab. */
const CONSTRUCTION: Point = { x: 777, y: 316 };

const OPEN_TRIES = 3;
/** Longer than a slow game takes to show a click (#292, #314). */
const SHOWS = { timeoutMs: 3500 } as const;
const POLL_MS = 100;

/** One try; the reason when it did not open. */
const tryToOpen = async ({
  game,
  log,
  wait,
  now,
  closeMessage,
}: ScreenDeps): Promise<string | null> => {
  await closeMessage();
  if ((await readTab(game)) !== null) {
    return null;
  }
  const seen = await game.look({ ...BOTTOM_BAR, tab: QUICK_REF_TAB });
  let tab = seen.tab[0];
  if (tab === undefined) {
    let codex = seen.codex[0];
    if (codex === undefined) {
      const attacks = seen.attacks[0];
      if (attacks === undefined) {
        return "neither CODEX nor ATTACKS is in view";
      }
      log("info", "close ATTACKS: it covers CODEX");
      await game.click(attacks.point);
      [codex] = await game.waitFor(BOTTOM_BAR.codex, SHOWS);
      if (codex === undefined) {
        return "CODEX did not come into view after a click on ATTACKS";
      }
    }
    await game.click(codex.point);
    [tab] = await game.waitFor(QUICK_REF_TAB, SHOWS);
    if (tab === undefined) {
      return "the Codex did not open";
    }
  }
  if ((await game.look(QUICK_REF_PAGE)).length === 0) {
    await game.click(tab.point);
    if ((await game.waitFor(QUICK_REF_PAGE, SHOWS)).length === 0) {
      return "the Quick Ref tab of the Codex did not open";
    }
  }
  await game.click(CONSTRUCTION);
  for (const end = now() + SHOWS.timeoutMs; ;) {
    const isLast = now() >= end;
    if ((await readTab(game)) !== null) {
      return null;
    }
    if (isLast) {
      return "Construction did not open from the Quick Ref tab";
    }
    await wait(POLL_MS);
  }
};

/** Opens Construction from wherever the character is. */
export const openConstruction = async (deps: ScreenDeps): Promise<void> => {
  for (let tries = 1; tries <= OPEN_TRIES; tries++) {
    if (tries > 1) {
      await deps.closePanels();
    }
    const reason = await tryToOpen(deps);
    if (reason === null) {
      return;
    }
    deps.log("warn", `try ${tries} of ${OPEN_TRIES}: ${reason}`);
  }
  throw new Error(`Construction did not open in ${OPEN_TRIES} tries`);
};

/** Brings a state of the screen about, or ends the job with the step's name. */
export const reachOrStop = async <S extends string | number>(
  deps: ReachDeps,
  step: string,
  state: ReachState<S>
): Promise<void> => {
  const { answer, clicks, state: last } = await reachState(deps, state);
  if (answer === "there") {
    return;
  }
  const sent = `${clicks} click${clicks === 1 ? "" : "s"}`;
  if (answer === "unchanged") {
    throw new Error(`${step}: nothing changed after ${sent}`);
  }
  throw new Error(
    clicks === 0
      ? `${step}: the screen reads ${last ?? "nothing known"}, so nothing was clicked`
      : `${step}: what came of ${sent} cannot be told, the screen reads ${last ?? "nothing known"}`
  );
};

export const openTab = (
  deps: ScreenDeps,
  tab: ConstructionTab
): Promise<void> =>
  reachOrStop(deps, `open the ${tab === "cogs" ? "Cogs" : "Buildings"} tab`, {
    read: () => readTab(deps.game),
    isThere: (open) => open === tab,
    click: TAB_POINTS[tab],
  });

/** Trash does not read "off": a click there could delete a Cog. */
export class TrashStaysOn extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrashStaysOn";
  }
}

/** The Cogs tab with trash off, before anything else is clicked there. Says
 *  whether trash read on before. */
const openCogsTrashOff = async (deps: ScreenDeps): Promise<boolean> => {
  const { game } = deps;
  let wasOn = false;
  await openTab(deps, "cogs");
  await reachOrStop(deps, "switch trash off", {
    read: async () => {
      const trash = await readSwitch(game, "trash");
      wasOn ||= trash === "on";
      return trash;
    },
    isThere: (trash) => trash === "off",
    click: TRASH,
  }).catch((error: unknown) => {
    throw endsHere(error) ? error : new TrashStaysOn(errorMessage(error));
  });
  return wasOn;
};

/** The same, and the Cog shelf as it is wanted. */
export const openCogs = async (
  deps: ScreenDeps,
  shelf: "open" | "shut" = "shut"
): Promise<void> => {
  await openCogsTrashOff(deps);
  await switchShelf(deps, shelf);
};

export const switchShelf = (
  deps: ScreenDeps,
  shelf: "open" | "shut"
): Promise<void> =>
  reachOrStop(deps, `have the Cog shelf ${shelf}`, {
    read: () => readSwitch(deps.game, "shelf"),
    isThere: (state) => state === (shelf === "open" ? "on" : "off"),
    click: SHELF,
  });

/** Has the Cogs show this rate, or none. */
export const showDisplay = async (
  deps: ScreenDeps,
  wanted: DisplayMode
): Promise<void> => {
  const { game } = deps;
  let last: DisplayMode | null = null;
  const reach = (isThere: (mode: DisplayMode) => boolean) =>
    reachOrStop(deps, "switch what the Cogs show", {
      read: async () => {
        last = await readDisplay(game);
        return last;
      },
      isThere,
      click: DISPLAY_SWITCH,
    });
  await reach(() => true);
  while (last !== wanted) {
    const from = last;
    await reach((mode) => mode !== from);
  }
};

/** Does a job that switches what the Cogs show, and puts back what the player
 *  had there, also when the job fails. A stopped Run sends no more input, so
 *  the next one that switches it puts it back. */
export const withDisplay = async (
  deps: ScreenDeps & { memory: CogMemory },
  job: () => Promise<void>
): Promise<void> => {
  const { game, log, memory } = deps;
  const players = memory.borrowsDisplay((await readDisplay(game)) ?? "none");
  const putBack = async () => {
    await showDisplay(deps, players);
    memory.returnedDisplay();
  };
  try {
    await job();
  } catch (error) {
    if (!(error instanceof OperationCancelledError)) {
      await putBack().catch((failed: unknown) =>
        log("warn", errorMessage(failed))
      );
    }
    throw error;
  }
  await putBack();
};

// ── The page of the Spare places (ADR 0084) ─────────────────────────────────

/** The game turns the page on the release over an arrow, and once more when a
 *  timer of its own, every second, runs while the button is down. So it is
 *  held as short as can be. */
const ARROW_CLICK = { holdTime: 10 } as const;
/** From the click to the first look, and from there to the second one: the
 *  second turn came 59 ms after the right page showed (#627). */
const PAGE_PAUSE_MS = 200;
/** For what does not read at the first look. */
const READS_MS = 1500;
/** Clicks on one arrow while the page stays. */
const ARROW_CLICKS = 3;
/** A page other than the one turned to, before the step fails. */
const MOST_WRONG_PAGES = 5;

/** Every wrong page is in the log with these words, so that a Run's log tells
 *  how many there were. */
export const wrongPage = (shows: number, meant: number): string =>
  `page ${shows} of the Spare places shows, not ${meant}`;

/** Turns to a page of the Spare places, 1 to 8, one click at a time. It is
 *  there when two Frames show it, with a pause between them. It clicks only
 *  while trash reads off: with trash on, a button that trashes the whole page
 *  can lie right under the arrows (game code). */
export const openSparePage = async (
  deps: ScreenDeps,
  wanted: number
): Promise<void> => {
  const { game, log, now, wait } = deps;
  const step = `turn to page ${wanted} of the Spare places`;
  let lastFrame: string | undefined;
  /** The page on a Frame after the last one looked at. */
  const look = async (): Promise<number> => {
    for (const end = now() + SHOWS.timeoutMs; ;) {
      const isLast = now() >= end;
      const { page, frame } = await readPageSeen(game);
      if (page !== null && (frame === undefined || frame !== lastFrame)) {
        lastFrame = frame;
        return page;
      }
      if (isLast) {
        throw new Error(
          `${step}: ${page === null ? "the page does not read" : "the Frame does not change"}`
        );
      }
      await wait(POLL_MS);
    }
  };
  const trashIsOff = async (): Promise<void> => {
    let trash = await readSwitch(game, "trash");
    for (const end = now() + READS_MS; trash === null && now() < end;) {
      await wait(POLL_MS);
      trash = await readSwitch(game, "trash");
    }
    if (trash !== "off") {
      throw new TrashStaysOn(`${step}: trash does not read off`);
    }
  };
  /** One page on or back; the page that shows then. */
  const turn = async (from: number): Promise<number> => {
    for (let clicks = 1; ; clicks++) {
      await trashIsOff();
      await game.click(PAGE_ARROWS[from < wanted ? "on" : "back"], ARROW_CLICK);
      await wait(PAGE_PAUSE_MS);
      let to = await look();
      for (const end = now() + SHOWS.timeoutMs; to === from && now() < end;) {
        await wait(POLL_MS);
        to = await look();
      }
      if (to !== from) {
        return to;
      }
      if (clicks === ARROW_CLICKS) {
        throw new Error(`${step}: page ${from} stays after ${clicks} clicks`);
      }
    }
  };

  let wrong = 0;
  const sawWrong = (page: number, meant: number): void => {
    wrong++;
    log("info", wrongPage(page, meant));
    if (wrong > MOST_WRONG_PAGES) {
      throw new Error(
        `${step}: page ${page} shows, after ${wrong} turns to a wrong page`
      );
    }
  };
  for (let page = await look(); ;) {
    if (page === wanted) {
      await wait(PAGE_PAUSE_MS);
      page = await look();
      if (page === wanted) {
        return;
      }
      sawWrong(page, wanted);
    }
    const meant = page + (page < wanted ? 1 : -1);
    page = await turn(page);
    if (page !== meant) {
      sawWrong(page, meant);
    }
  }
};

/** Right before input that is meant for this page: it is read once more, and
 *  turned back to when it is another one. Trash must be off. */
export const keepSparePage = async (
  deps: ScreenDeps,
  page: number
): Promise<void> => {
  const shows = await readPage(deps.game);
  if (shows === page) {
    return;
  }
  if (shows !== null) {
    deps.log("info", `${wrongPage(shows, page)}: turn back`);
  }
  await openSparePage(deps, page);
};

/** What `read` sees on this page, which `openSparePage` brought in view: the
 *  page is read after it, and what was seen on another one is read again. So
 *  this is also the read right before a click. Null when the page does not
 *  read. Trash must be off. */
export const readOnPage = async <T>(
  deps: ScreenDeps,
  page: number,
  read: () => Promise<T>
): Promise<T | null> => {
  for (let tries = 0; ; tries++) {
    const seen = await read();
    const shows = await readPage(deps.game);
    if (shows === page) {
      return seen;
    }
    if (shows === null) {
      return null;
    }
    if (tries === MOST_WRONG_PAGES) {
      throw new Error(
        `look at page ${page} of the Spare places: ${wrongPage(shows, page)}`
      );
    }
    deps.log("info", `${wrongPage(shows, page)}: turn back`);
    await openSparePage(deps, page);
  }
};

/** The same, when nothing can go on without it. */
export const mustReadOnPage = async <T>(
  deps: ScreenDeps,
  page: number,
  read: () => Promise<T>
): Promise<T> => {
  const { now, wait } = deps;
  for (const end = now() + READS_MS; ;) {
    const isLast = now() >= end;
    const seen = await readOnPage(deps, page, read);
    if (seen !== null) {
      return seen;
    }
    if (isLast) {
      throw new Error(
        `look at page ${page} of the Spare places: the page does not read`
      );
    }
    await wait(POLL_MS);
  }
};

export const closeConstruction = ({ game, ...deps }: ScreenDeps) =>
  reachOrStop({ game, ...deps }, "close Construction", {
    read: async () => {
      if ((await readTab(game)) !== null) {
        return "open";
      }
      // With no tab in view it may also be covered.
      return (await game.look(BOTTOM_BAR.codex)).length > 0 ? "closed" : null;
    },
    isThere: (state) => state === "closed",
    click: CLOSE,
  });

/** The one way into Construction for every mode: before anything else is done
 *  there, trash is read off (ADR 0084). When it does not read off, Construction
 *  is closed and opened once more, as the game then sets it off. The log says
 *  what trash read, so a good Run shows that it was looked at. */
export const enterConstruction = async (deps: ScreenDeps): Promise<void> => {
  for (let isLast = false; ; isLast = true) {
    await openConstruction(deps);
    try {
      const wasOn = await openCogsTrashOff(deps);
      deps.log(
        "info",
        wasOn
          ? "trash read on, was switched off, and reads off now"
          : "trash reads off"
      );
      return;
    } catch (error) {
      if (endsHere(error)) {
        throw error;
      }
      const reason = errorMessage(error);
      if (!isLast) {
        deps.log("warn", `${reason}. Open Construction anew`);
        await closeConstruction(deps);
        continue;
      }
      await closeConstruction(deps).catch((failed: unknown) => {
        if (endsHere(failed)) {
          throw failed;
        }
        deps.log("warn", errorMessage(failed));
      });
      deps.log(
        "error",
        `${reason}. Trash was not seen off, so nothing is done in Construction`
      );
      throw error;
    }
  }
};

/** Construction by the latest Save; null, and said why, without one. */
export const savedConstruction = ({
  log,
  save,
}: ModeDeps): ConstructionSave | null => {
  const snapshot = save.latest();
  const saved = snapshot === null ? null : parseConstructionSave(snapshot.save);
  if (saved === null) {
    log(
      "warn",
      snapshot === null
        ? "nothing done: no Save yet, sign in to sync one"
        : "nothing done: the Save holds no Construction"
    );
  }
  return saved;
};

/** Does the job with Construction open, and closes it: also when the job
 *  fails, as that switches trash and Place Flags off. A stopped Run sends no
 *  more input.
 *
 *  The job gets the deps to act with: they keep off the daily gift bar. */
export const inConstruction = async <D extends ScreenDeps>(
  deps: D,
  job: (deps: D) => Promise<void>,
  /** A failure the caller goes on from. */
  {
    isExpected = () => false,
  }: { isExpected?: (error: unknown) => boolean } = {}
): Promise<void> => {
  const { log } = deps;
  // Looked for before anything is opened over it.
  const guarded = { ...deps, ...(await keepOffGiftBar(deps.game)) };
  await enterConstruction(deps);
  try {
    await job(guarded);
  } catch (error) {
    if (!(error instanceof OperationCancelledError)) {
      if (!isExpected(error)) {
        log("error", `${errorMessage(error)}. Close Construction`);
      }
      await closeConstruction(deps).catch((failed: unknown) =>
        log("warn", errorMessage(failed))
      );
    }
    throw error;
  }
  await closeConstruction(deps);
};
