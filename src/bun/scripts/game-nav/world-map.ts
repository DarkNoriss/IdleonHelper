// Closing open panels and getting to a town by the world map (#209, #406).

import { basename } from "node:path";
import { errorMessage } from "../../../shared/error-message";
import type { Game, Point, Sighting, Target } from "../../game/game";
import { isCancellation } from "../../game/protocol";
import { type CancellationToken, delay } from "../../utils/cancellation-token";
import { runContext, type RunContextStore } from "../../utils/run-context";
import { titleText } from "../_shared/game-text";
import { closeMenu } from "../keys";
import { nextKeptFrame } from "../world7/sushi-station/board-reader";

export const MAP_BUTTON: Target = { image: "ui/map" };
/**
 * The game menu's CHANGE SERVER button (#244 pass 7). Escape with no panel
 * open opens this menu, and the menu takes the arrow keys.
 */
export const GAME_MENU: Target = { image: "ui/menu/change_server" };
/** On the world map (#209): the WORLD 7 tab, double-clicked, then TELEPORT. */
export const WORLD_7_TAB: Point = { x: 38, y: 86 };
export const TELEPORT_BUTTON: Point = { x: 316, y: 464 };

/** Where the open world map names a map. */
export const MAP_TITLE = titleText({ x: 95, y: 49, width: 330 });

/** Whether the world map lies over the game. It is told also when a letter of
 *  the map's name does not read, as under a character's icon (#810). */
export const isWorldMapOpen = async (
  game: Pick<Game, "readText">
): Promise<boolean> => (await game.readText(MAP_TITLE)).text.includes("Map:");

/** What was asked for cannot be done under the game menu. */
export class GameMenuOpen extends Error {
  constructor(what: string) {
    super(`${what}. Close it in the game`);
    this.name = "GameMenuOpen";
  }
}

const whereSeen = ([seen]: readonly Sighting[]): string =>
  seen === undefined
    ? "not seen"
    : `seen at ${seen.point.x}, ${seen.point.y} with a score of ${seen.score.toFixed(3)}`;

type MenuFrame = "stays" | "over-auto";
/** What each Run has kept: its context is a new one each time. */
const menuFrames = new WeakMap<RunContextStore, Set<MenuFrame>>();

/**
 * The menu is one image match, and a wrong one stops every trip: this logs the
 * match and keeps a Frame, once a Run for each reason, so that a real menu can
 * be told from it later. Outside a Run there is only the log line.
 */
export const keepMenuFrame = async (
  game: Pick<Game, "look">,
  why: MenuFrame,
  seen: readonly Sighting[],
  log: (level: "info" | "warn", msg: string) => void
): Promise<void> => {
  log(
    "info",
    `the game menu is taken for open: its CHANGE SERVER button is ${whereSeen(seen)}`
  );
  const run = runContext.getStore();
  if (run?.keptFrameDir === undefined) {
    return;
  }
  const kept = menuFrames.get(run) ?? new Set<MenuFrame>();
  if (kept.has(why)) {
    return;
  }
  menuFrames.set(run, kept.add(why));
  try {
    const file = nextKeptFrame(run.keptFrameDir(), `game-menu-${why}`);
    if (file !== null) {
      const now = await game.look(GAME_MENU, { saveFrameTo: file });
      log(
        "info",
        `Kept Frame ${basename(file)}: on it the button is ${whereSeen(now)}`
      );
    }
  } catch (error) {
    if (isCancellation(error)) {
      throw error;
    }
    log("warn", `the Frame was not kept: ${errorMessage(error)}`);
  }
};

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
  let seen: Sighting[] = [];
  for (let escapes = 1; escapes <= MAX_ESCAPES; escapes++) {
    await closeMenu(game, token);
    const deadline = Date.now() + ESCAPE_SHOWS_MS;
    for (;;) {
      // Asked before the look, so the last look is never an early one.
      const isLast = Date.now() >= deadline;
      seen = await game.look(GAME_MENU);
      if (seen.length === 0) {
        return true;
      }
      if (isLast) {
        break;
      }
      await delay(MENU_POLL_MS, token);
    }
  }
  await keepMenuFrame(game, "stays", seen, log);
  log("warn", `the game menu is still open after ${MAX_ESCAPES} Escapes`);
  return false;
};

/**
 * Closes the world map, seen open, and sees it closed. It can ignore every
 * Escape (seen live, #810); a click on MAP closed it then. Throws when it stays:
 * a walk or a click under it does not reach the game.
 */
const closeWorldMap = async (
  game: Game,
  token: CancellationToken,
  log: (level: "info" | "warn", msg: string) => void
): Promise<void> => {
  const goes = async (): Promise<boolean> => {
    const deadline = Date.now() + ESCAPE_SHOWS_MS;
    for (;;) {
      const isLast = Date.now() >= deadline;
      if (!(await isWorldMapOpen(game))) {
        return true;
      }
      if (isLast) {
        return false;
      }
      await delay(MENU_POLL_MS, token);
    }
  };
  log("info", "close the world map: it is open");
  for (let tries = 0; tries < MAX_ESCAPES; tries++) {
    await closeMenu(game, token);
    if (await goes()) {
      return;
    }
    log("info", "the world map is still open after Escape: click MAP");
    await game.clickWhenSeen(MAP_BUTTON);
    if (await goes()) {
      return;
    }
  }
  throw new Error("the world map is still open: close it in the game");
};

/**
 * Escape closes an open panel; with none open it opens the game menu, closed
 * again here. A slow game shows the menu late (#526), so this waits for it,
 * the full time when a panel was open. A menu already open is only closed.
 * The world map is seen closed first. An Escape lost with another panel open is
 * not noticed: read your own screen after.
 * False when the game menu is still open: no trip may start from there (#749).
 */
export const closePanels = async (
  game: Game,
  token: CancellationToken,
  log: (level: "info" | "warn", msg: string) => void
): Promise<boolean> => {
  if (await isWorldMapOpen(game)) {
    await closeWorldMap(game, token, log);
  }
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
