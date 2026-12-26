// The way to the Alchemy screen, to one Bubble on it, and out again (#644,
// ADR 0064). For every mode of the Alchemy Script. A Bubble is found by its
// place, and which one is open is read from where its panel stands.
//
// Never an Escape between two Bubbles: it closes all of Alchemy.

import { bubbleLabel } from "../../../../shared/alchemy/bubble-labels";
import type { Bubble } from "../../../../shared/alchemy/bubbles";
import { errorMessage } from "../../../../shared/error-message";
import { CAULDRON_ORDER } from "../../../../types/alchemy";
import type { Point } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import { endsHere } from "../../_shared/away/go-away";
import { FrozenFrames } from "../../_shared/back-off";
import { keepOffGiftBar } from "../../_shared/gift-bar";
import {
  BOTTOM_BAR,
  openByQuickRef,
  type WayInDeps,
} from "../../_shared/quick-ref-way-in";
import { reachOrStop, reachState } from "../../_shared/reach-state";
import {
  type AlchemyScreen,
  type AlchemyTab,
  bubblePoint,
  EXIT,
  isUnderPanel,
  PAGE_ARROWS,
  pageOf,
  readAlchemy,
  TAB_CLICKS,
} from "./alchemy-screen";

export type AlchemyLog = WayInDeps["log"];
export type ScreenDeps = WayInDeps;
export type ModeDeps = ScreenDeps & { save: RunSave };

/** Alchemy's button on the Quick Ref tab. */
const ALCHEMY: Point = { x: 460, y: 347 };

/** From where down no click of Alchemy goes near the CLAIM of the daily gift
 *  bar: Sigils 16 to 18 are clicked at y 429. A guess, on the safe side: how
 *  far up CLAIM reaches is not known. */
export const CLAIM_FROM_Y = 420;

/** How long a read that cannot be told is repeated: longer than a slow game
 *  takes to show a click (#292, #314). */
export const READS_MS = 3500;
const POLL_MS = 50;
/** Clicks on one arrow while the page stays. */
const ARROW_CLICKS = 3;
/** A page other than the one turned to, before the step fails. */
const MOST_WRONG_PAGES = 5;
/** Holds no longer than it must: a click counts on the release. */
export const SHORT_CLICK = { holdTime: 10 } as const;

/** What a step had to know of one Bubble could not be read, or a click there
 *  did nothing: that Bubble is left out, and nothing more is clicked on it. */
export class CannotTell extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CannotTell";
  }
}

/** Which screen this is does not read: nothing can go on. */
export class ScreenUnknown extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScreenUnknown";
  }
}

/** A read that cannot be told now. */
export class Unread {
  constructor(
    readonly what: string,
    readonly isScreen = false
  ) {}
}

/**
 * What two looks in a row agree on: a number that flies by can cover another
 * one. It waits for `isDone` as long as for a read; what stands then is the
 * answer, done or not. Throws when nothing can be told.
 *
 * With `frameOf`, the Frame that a look read last, two looks at the same Frame
 * count as one: a game that stalls would else agree with itself.
 */
export const steady = async <T>(
  { wait, now }: Pick<ScreenDeps, "wait" | "now">,
  read: () => Promise<T | Unread>,
  isDone: (state: T) => boolean = () => true,
  frameOf: () => string | undefined = () => undefined
): Promise<T> => {
  let frame: string | undefined;
  let isStill = true;
  let before: string | null = null;
  let stands: T | null = null;
  let unread: Unread | null = null;
  for (const end = now() + READS_MS; ;) {
    const isLast = now() >= end;
    const seen = await read();
    const seenOn = frameOf();
    const isSameFrame = seenOn !== undefined && seenOn === frame;
    isStill &&= isSameFrame || (frame === undefined && seenOn !== undefined);
    frame = seenOn;
    if (isLast && isStill) {
      throw new FrozenFrames("the Frame stays byte-identical while it is read");
    }
    if (seen instanceof Unread) {
      unread = seen;
      before = null;
      stands = null;
    } else {
      const key = JSON.stringify(seen);
      if (!isSameFrame || key !== before) {
        stands = key === before ? seen : null;
      }
      before = key;
      if (stands !== null && isDone(stands)) {
        return stands;
      }
    }
    if (isLast) {
      if (stands !== null) {
        return stands;
      }
      const what = unread?.what ?? "what the screen shows";
      throw unread?.isScreen
        ? new ScreenUnknown(`${what} does not read`)
        : new CannotTell(
            unread === null
              ? `${what} does not stand still`
              : `${what} does not read`
          );
    }
    await wait(POLL_MS);
  }
};

/** The open tab, for as long as the game may take to show it. */
export const openTab = (deps: ScreenDeps, tab: AlchemyTab): Promise<void> =>
  reachOrStop(deps, `open the ${tab} tab`, {
    read: async () => (await readAlchemy(deps.game)).tab,
    isThere: (open) => open === tab,
    click: TAB_CLICKS[tab],
  });

export const openAlchemy = (deps: ScreenDeps): Promise<void> =>
  openByQuickRef(deps, {
    name: "Alchemy",
    button: ALCHEMY,
    isOpen: async () => (await readAlchemy(deps.game)).tab !== null,
  });

export const closeAlchemy = (deps: ScreenDeps): Promise<void> =>
  reachOrStop(deps, "close Alchemy", {
    read: async () => {
      if ((await readAlchemy(deps.game)).tab !== null) {
        return "open";
      }
      // With no tab in view it may also be covered.
      return (await deps.game.look(BOTTOM_BAR.codex)).length > 0
        ? "closed"
        : null;
    },
    isThere: (state) => state === "closed",
    click: EXIT,
  });

/** Does the job with Alchemy open, and closes it, also when the job fails. A
 *  stopped Run, and one on Frozen Frames, sends no more input.
 *
 *  The job gets the deps to act with: they keep off the daily gift bar. */
export const inAlchemy = async <D extends ScreenDeps>(
  deps: D,
  job: (deps: D) => Promise<void>
): Promise<void> => {
  // Looked for before anything is opened over it.
  const guarded = {
    ...deps,
    ...(await keepOffGiftBar(deps.game, CLAIM_FROM_Y)),
  };
  await openAlchemy(deps);
  try {
    await job(guarded);
  } catch (error) {
    if (!endsHere(error)) {
      deps.log("error", `${errorMessage(error)}. Close Alchemy`);
      await closeAlchemy(deps).catch((failed: unknown) => {
        if (endsHere(failed)) {
          throw failed;
        }
        deps.log("warn", errorMessage(failed));
      });
    }
    throw error;
  }
  await closeAlchemy(deps);
};

// ── One Bubble ──────────────────────────────────────────────────────────────

type Pages = AlchemyScreen["pages"];
/** The Brewing tab: a panel whose Bubble cannot be told is unread. */
type Brewing = { pages: Pages; open: Bubble | null };

export const readBrewing = async (
  { game }: Pick<ScreenDeps, "game">,
  before: Pages
): Promise<Brewing | Unread> => {
  const { tab, pages, open, hasPanel } = await readAlchemy(game, before);
  return tab !== "brewing"
    ? new Unread("the Brewing tab", true)
    : hasPanel && open === null
      ? new Unread("which Bubble is open")
      : { pages, open };
};

/** The way from Bubble to Bubble on the Brewing tab. */
export const createBubbles = (deps: ScreenDeps) => {
  const { game, log, wait } = deps;
  /** As last read: an open panel can hide the page it was opened on. */
  let pages: Pages = [];

  const look = async (
    isDone?: (state: Brewing) => boolean
  ): Promise<Brewing> => {
    const seen = await steady(deps, () => readBrewing(deps, pages), isDone);
    pages = seen.pages.map((page, i) => page ?? pages[i] ?? null);
    return seen;
  };

  /** One click on a Bubble opens its panel, a second one closes it. */
  const press = async (
    bubble: Bubble,
    step: string,
    wanted: number | "none"
  ): Promise<void> => {
    const { answer, clicks, state } = await reachState<number | "none">(deps, {
      read: async () => {
        const seen = await readBrewing(deps, pages);
        return seen instanceof Unread ? null : (seen.open?.flatIndex ?? "none");
      },
      isThere: (open) => open === wanted,
      click: bubblePoint(bubble),
    });
    if (answer !== "there") {
      throw new CannotTell(
        `${step}: ${
          answer === "unchanged"
            ? `nothing changed after ${clicks} clicks`
            : `the screen reads ${state === null ? "nothing known" : state === "none" ? "no panel" : `the panel of Bubble ${state}`}`
        }`
      );
    }
  };

  const turnTo = async (bubble: Bubble, first: number): Promise<void> => {
    const cauldron = CAULDRON_ORDER.indexOf(bubble.cauldron);
    const wanted = pageOf(bubble);
    const step = `turn to page ${wanted} of the ${bubble.cauldron} cauldron`;
    let wrong = 0;
    for (let page = first; page !== wanted;) {
      const meant = page + (page < wanted ? 1 : -1);
      const from = page;
      for (let clicks = 1; page === from; clicks++) {
        await game.click(
          PAGE_ARROWS[cauldron]![from < wanted ? "on" : "back"],
          SHORT_CLICK
        );
        await wait(POLL_MS);
        const seen = await look(({ pages: now }) => now[cauldron] !== from);
        const shows = seen.pages[cauldron];
        if (!shows) {
          throw new CannotTell(`${step}: the page does not read`);
        }
        page = shows;
        if (page === from && clicks === ARROW_CLICKS) {
          throw new CannotTell(
            `${step}: page ${from} stays after ${clicks} clicks`
          );
        }
      }
      if (page !== meant) {
        wrong++;
        log("info", `${step}: page ${page} shows, not ${meant}`);
        if (wrong > MOST_WRONG_PAGES) {
          throw new CannotTell(`${step}: ${wrong} turns to a wrong page`);
        }
      }
    }
  };

  return {
    pages: (): Pages => pages,

    /** Opens its panel. A panel over it, or over the arrow that is needed, is
     *  closed first; otherwise the click switches from one to the other. */
    open: async (bubble: Bubble): Promise<void> => {
      const { open } = await look();
      if (open?.flatIndex === bubble.flatIndex) {
        return;
      }
      const cauldron = CAULDRON_ORDER.indexOf(bubble.cauldron);
      const page = pages[cauldron];
      if (!page) {
        throw new CannotTell(
          `the page of the ${bubble.cauldron} cauldron does not read`
        );
      }
      const wanted = pageOf(bubble);
      const next =
        page === wanted
          ? bubblePoint(bubble)
          : PAGE_ARROWS[cauldron]![page < wanted ? "on" : "back"];
      if (open !== null && isUnderPanel(open, next)) {
        await press(open, `close ${bubbleLabel(open)}`, "none");
      }
      await turnTo(bubble, page);
      await press(bubble, `open ${bubbleLabel(bubble)}`, bubble.flatIndex);
    },
  };
};

export type Bubbles = ReturnType<typeof createBubbles>;

/** Alchemy on its Brewing tab, with no panel open that cannot be told: only
 *  leaving Alchemy closes one of those. */
export const toBrewing = async (deps: ScreenDeps): Promise<void> => {
  await openTab(deps, "brewing");
  try {
    await steady(deps, () => readBrewing(deps, []));
  } catch (error) {
    if (!(error instanceof CannotTell)) {
      throw error;
    }
    deps.log("info", `${error.message}: open Alchemy anew`);
    await closeAlchemy(deps);
    await openAlchemy(deps);
    await openTab(deps, "brewing");
  }
};
