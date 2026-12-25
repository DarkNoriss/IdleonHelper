// The way to a screen that has a button on the Codex's Quick Ref tab (ADR
// 0064): CODEX, Quick Ref, that button, from any map. A Script gives its
// button's point and how to tell that its screen is open.

import type { Game, Point } from "../../game/game";
import type { ReachDeps } from "./reach-state";

export type WayInDeps = ReachDeps & {
  game: Game;
  log: (level: "info" | "warn" | "error", msg: string) => void;
  /** Closes the message from Lava, if there is one. */
  closeMessage: () => Promise<void>;
  /** Closes whatever panel is open. */
  closePanels: () => Promise<void>;
};

export type QuickRefScreen = {
  /** For the log and the errors. */
  name: string;
  /** Its button on the Quick Ref tab. */
  button: Point;
  isOpen: () => Promise<boolean>;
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

const OPEN_TRIES = 3;
/** Longer than a slow game takes to show a click (#292, #314). */
const SHOWS = { timeoutMs: 3500 } as const;
const POLL_MS = 100;

/** One try; the reason when it did not open. */
const tryToOpen = async (
  { game, log, wait, now, closeMessage }: WayInDeps,
  { name, button, isOpen }: QuickRefScreen
): Promise<string | null> => {
  await closeMessage();
  if (await isOpen()) {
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
  await game.click(button);
  for (const end = now() + SHOWS.timeoutMs; ;) {
    const isLast = now() >= end;
    if (await isOpen()) {
      return null;
    }
    if (isLast) {
      return `${name} did not open from the Quick Ref tab`;
    }
    await wait(POLL_MS);
  }
};

/** Opens the screen from wherever the character is. */
export const openByQuickRef = async (
  deps: WayInDeps,
  screen: QuickRefScreen
): Promise<void> => {
  for (let tries = 1; tries <= OPEN_TRIES; tries++) {
    if (tries > 1) {
      await deps.closePanels();
    }
    const reason = await tryToOpen(deps, screen);
    if (reason === null) {
      return;
    }
    deps.log("warn", `try ${tries} of ${OPEN_TRIES}: ${reason}`);
  }
  throw new Error(`${screen.name} did not open in ${OPEN_TRIES} tries`);
};
