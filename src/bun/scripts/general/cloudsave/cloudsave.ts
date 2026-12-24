import type { Game } from "../../../game/game";
import {
  type CancellationToken,
  delay,
} from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import {
  clickPlay,
  clickSlot,
  MAIN_MENU_PLAY,
  pageBack,
  pageNext,
} from "../../game-nav/main-menu";
import {
  CURRENTLY_PLAYING,
  openPlayers,
  PLAYERS_LEAVE,
  PLAYERS_PAGE_BACK,
  PLAYERS_PAGE_NEXT,
  playingSlot,
} from "../../game-nav/players";

const findCurrentPlayingSlot = async (game: Game): Promise<number | null> =>
  playingSlot(await game.look(CURRENTLY_PLAYING));

/**
 * Identifies which page the active character is on by going to page 1 first,
 * looking for currently_playing, and if not found falling back to page 2.
 * Returns its page and slot, both from 0, or null if not located.
 */
const locateActiveCharacter = async (
  game: Game
): Promise<{ page: 0 | 1; slot: number } | null> => {
  // Always start on page 1 - clicking page_back is a no-op if already there.
  const backClicked = await game.clickWhenSeen(PLAYERS_PAGE_BACK);
  if (backClicked === null) {
    logger.log("cloudsave - players page_back not found, assuming page 1");
  }

  const slotOnPage1 = await findCurrentPlayingSlot(game);
  if (slotOnPage1 !== null) {
    return { page: 0, slot: slotOnPage1 };
  }

  logger.log("cloudsave - not on page 1, advancing to page 2");
  const nextClicked = await game.clickWhenSeen(PLAYERS_PAGE_NEXT);
  if (nextClicked === null) {
    logger.error("cloudsave - players page_next not found");
    return null;
  }

  const slotOnPage2 = await findCurrentPlayingSlot(game);
  if (slotOnPage2 !== null) {
    return { page: 1, slot: slotOnPage2 };
  }

  logger.error("cloudsave - currently_playing not found on page 1 or page 2");
  return null;
};

const waitForMainMenu = async (game: Game): Promise<boolean> => {
  // Wait on the main-menu Play button, not page_next - the Play button uses
  // the brighter HSV range (v >= 128) which is unique to the main menu, while
  // page_next can false-match against the player-select page_next button.
  const matches = await game.waitFor(MAIN_MENU_PLAY);
  if (matches.length > 0) {
    logger.log("cloudsave - main menu reached");
    return true;
  }
  logger.error("cloudsave - main menu not detected");
  return false;
};

const enterMainMenu = async (
  game: Game,
  token: CancellationToken
): Promise<boolean> => {
  const clicked = await game.clickWhenSeen(PLAYERS_LEAVE);
  if (clicked === null) {
    logger.error("cloudsave - player_menu_and_cloudsave button not found");
    return false;
  }
  await delay(750, token);

  return await waitForMainMenu(game);
};

/**
 * Performs an Idleon cloud save by stepping out to player-select, identifying
 * the currently active character, walking through the menu, and re-entering
 * play on the same character.
 *
 * Reusable across the app - call from any script that needs a forced cloudsave.
 * Requires the game to be in a state where the top-of-screen UI is visible.
 */
export const cloudsave = async (
  token: CancellationToken,
  game: Game
): Promise<boolean> => {
  logger.log("cloudsave - start");

  if (!(await openPlayers(game))) {
    return false;
  }

  const located = await locateActiveCharacter(game);
  if (!located) {
    return false;
  }
  logger.log(
    `cloudsave - active character on page ${located.page + 1}, slot ${located.slot + 1}`
  );

  if (!(await enterMainMenu(game, token))) {
    return false;
  }

  // One arrow is enough: no page but the first two is ever looked at above.
  await (located.page === 1 ? pageNext(game) : pageBack(game));
  await clickSlot(game, located.slot);
  await clickPlay(game);

  logger.log("cloudsave - done");
  return true;
};
