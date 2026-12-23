// Closing open panels and getting to a town by the world map (#209, #406).

import type { Game, Point, Target } from "../../game/game";
import type { CancellationToken } from "../../utils/cancellation-token";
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

/** Escape closes an open panel; with none open it opens the game menu, closed again here. */
export const closePanels = async (
  game: Game,
  token: CancellationToken,
  log: (level: "info", msg: string) => void
): Promise<void> => {
  await closeMenu(game, token);
  if ((await game.look(GAME_MENU)).length > 0) {
    log(
      "info",
      "close the game menu — the Escape opened it: no panel was open"
    );
    await closeMenu(game, token);
  }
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
