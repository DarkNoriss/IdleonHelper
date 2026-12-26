// Closing open panels and getting to a town by the world map (#209, #406).

import type { Game, Point, Target } from "../../game/game";
import { type CancellationToken, delay } from "../../utils/cancellation-token";
import { closeMenu } from "../keys";

export const MAP_BUTTON: Target = { image: "ui/map" };
/**
 * The game menu's CHANGE SERVER button (#244 pass 7). Escape with no panel
 * open opens this menu, and the menu takes the arrow keys.
 */
export const GAME_MENU: Target = { image: "ui/menu/change_server" };
/** On the world map (#209): the WORLD 7 tab, double-clicked, then TELEPORT. */
export const WORLD_7_TAB: Point = { x: 38, y: 86 };
export const TELEPORT_BUTTON: Point = { x: 316, y: 464 };

/** What was asked for cannot be done under the game menu. */
export class GameMenuOpen extends Error {
  constructor(what: string) {
    super(`${what}. Close it in the game`);
    this.name = "GameMenuOpen";
  }
}

/** Longer than the longest stall measured, about 1 s (#292). */
const ESCAPE_SHOWS_MS = 1500;
const MENU_POLL_MS = 50;
const MAX_ESCAPES = 3;

/**
 * Closes the game menu, seen open. Escape would open it again, so another one
 * is sent only while the menu still shows after the wait: the game lost it.
 * False when it is still open after the last one.
 */
const closeGameMenu = async (
  game: Game,
  token: CancellationToken,
  log: (level: "info" | "warn", msg: string) => void
): Promise<boolean> => {
  for (let escapes = 1; escapes <= MAX_ESCAPES; escapes++) {
    await closeMenu(game, token);
    const deadline = Date.now() + ESCAPE_SHOWS_MS;
    for (;;) {
      // Asked before the look, so the last look is never an early one.
      const isLast = Date.now() >= deadline;
      if ((await game.look(GAME_MENU)).length === 0) {
        return true;
      }
      if (isLast) {
        break;
      }
      await delay(MENU_POLL_MS, token);
    }
  }
  log("warn", `the game menu is still open after ${MAX_ESCAPES} Escapes`);
  return false;
};

/**
 * Escape closes an open panel; with none open it opens the game menu, closed
 * again here. A slow game shows the menu late (#526), so this waits for it,
 * the full time when a panel was open. A menu already open is only closed.
 * An Escape lost with a panel open is not noticed: read your own screen after.
 * False when the game menu is still open: no trip may start from there (#749).
 */
export const closePanels = async (
  game: Game,
  token: CancellationToken,
  log: (level: "info" | "warn", msg: string) => void
): Promise<boolean> => {
  if ((await game.look(GAME_MENU)).length > 0) {
    log("info", "close the game menu — it was open already");
    return closeGameMenu(game, token, log);
  }
  await closeMenu(game, token);
  const opened = await game.waitFor(GAME_MENU, { timeoutMs: ESCAPE_SHOWS_MS });
  if (opened.length > 0) {
    log(
      "info",
      "close the game menu — the Escape opened it: no panel was open"
    );
    return closeGameMenu(game, token, log);
  }
  return true;
};

/**
 * MAP, WORLD 7, TELEPORT. False when the MAP button is not seen; true once
 * TELEPORT is clicked: the arrival is the caller's to look for.
 */
export const teleportToWorld7 = async (game: Game): Promise<boolean> => {
  if ((await game.clickWhenSeen(MAP_BUTTON)) === null) {
    return false;
  }
  await game.click(WORLD_7_TAB, { times: 2 });
  await game.click(TELEPORT_BUTTON);
  return true;
};
