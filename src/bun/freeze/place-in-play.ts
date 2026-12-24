// Who is in play when the Frame of the proof had no bar, so that no name was kept to
// compare (#461): the Players screen says "Currently_Playing!" at one place,
// and that has to be the kept one. It clicks nothing there but the arrows,
// because a click on another character switches to it.

import type { Game } from "../game/game";
import {
  PAGE_TURN_MS,
  PLACES_PER_PAGE,
  pageOf,
} from "../scripts/game-nav/main-menu";
import {
  CURRENTLY_PLAYING,
  openPlayers,
  PLAYERS_PAGE_BACK,
  PLAYERS_PAGE_NEXT,
  playingSlot,
} from "../scripts/game-nav/players";
import { closeMenu } from "../scripts/keys";
import { type CancellationToken, delay } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import type { KeptCharacter } from "./kept-character";

/** How long a page may take to say it (guess). */
const SAYS_WITHIN_MS = 1500;

/**
 * Whether the character in play stands at the kept place. False also when the
 * screen does not open or says nothing: then it is not sure. Needs a character
 * in play with nothing over the Players button; closes the screen again.
 */
export const isInPlayAtPlace = async ({
  game,
  token,
  place,
}: {
  game: Game;
  token: CancellationToken;
  place: NonNullable<KeptCharacter["place"]>;
}): Promise<boolean> => {
  if (!(await openPlayers(game))) {
    return false;
  }
  const lastPage = pageOf(place.count);
  // One press more than it can take: a lost one must not shift every page.
  for (let i = 0; i <= lastPage; i++) {
    await game.clickWhenSeen(PLAYERS_PAGE_BACK);
    await delay(PAGE_TURN_MS, token);
  }
  // Every page up to it is looked at: seen on an earlier one, it is another
  // place, and an arrow that was lost does not make it the kept one.
  let playing: number | null = null;
  for (let page = 0; page <= pageOf(place.index); page++) {
    if (page > 0) {
      await game.clickWhenSeen(PLAYERS_PAGE_NEXT);
      await delay(PAGE_TURN_MS, token);
    }
    const slot = playingSlot(
      await game.waitFor(CURRENTLY_PLAYING, { timeoutMs: SAYS_WITHIN_MS })
    );
    if (slot !== null) {
      playing = page * PLACES_PER_PAGE + slot;
      break;
    }
  }
  await closeMenu(game, token);
  const isRight = playing === place.index;
  logger.log(
    `players: ${playing === null ? "not seen who is in play" : `the character in play is ${isRight ? "" : "not "}at the kept place`}`
  );
  return isRight;
};
