// The way to the Construction screen and out again (ADR 0064): CODEX, Quick
// Ref, Construction, from any map. For every mode of the Construction Script.

import type { Game, Point } from "../../../game/game";
import {
  type ReachDeps,
  type ReachState,
  reachState,
} from "../../_shared/reach-state";
import {
  CLOSE,
  type ConstructionTab,
  readTab,
  TAB_POINTS,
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
};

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
