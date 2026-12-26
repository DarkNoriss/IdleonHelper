// What the app does once the character is in play after a Game restart (#460,
// #461): it closes a message from Lava before anything is compared, and turns
// AUTO on again as the last step. Only on a game the app started. Neither can
// make the restart a failed one: what does not work is a warning.

import { errorMessage } from "../../shared/error-message";
import type { Game } from "../game/game";
import { isCancellation } from "../game/protocol";
import { keepAuto, readAuto } from "../scripts/game-nav/auto";
import {
  closeLavaMessage,
  LAVA_MESSAGE,
} from "../scripts/game-nav/lava-message";
import { type CancellationToken, delay } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import type { KeptCharacter } from "./kept-character";

/** How long after the map appears a message may still come (#460). */
const MESSAGE_WITHIN_MS = 5000;
const LOOK_MS = 500;

type Arrival = { game: Game; token: CancellationToken };

const throwIfStopped = (error: unknown, token: CancellationToken): void => {
  token.throwIfCancelled();
  if (isCancellation(error)) {
    throw error;
  }
};

/** Looks for a message from Lava and closes it. Nothing else is clicked. */
export const clearTheWay = async ({ game, token }: Arrival): Promise<void> => {
  // The time-away panel's own button was never seen; the daily gift has one
  // with the same word (#481).
  logger.log(
    "game restart: a time-away panel, if there is one, is left open: the app cannot claim it"
  );
  try {
    const end = Date.now() + MESSAGE_WITHIN_MS;
    for (;;) {
      if ((await game.look(LAVA_MESSAGE)).length > 0) {
        return await closeLavaMessage(game, token, (level, msg) =>
          logger[level](`game restart: ${msg}`)
        );
      }
      if (Date.now() >= end) {
        return;
      }
      await delay(LOOK_MS, token);
    }
  } catch (error) {
    throwIfStopped(error, token);
    logger.warn(
      `game restart: the look for a message from Lava failed - ${errorMessage(error)}`
    );
  }
};

/**
 * Turns AUTO on when it was on in the Frame of the proof: the game turns it off for
 * a character that was away for more than 120 s (game code). For the right
 * character only.
 */
export const putAutoBack = async ({
  game,
  token,
  before,
  leavesAuto,
}: Arrival & {
  before: KeptCharacter["auto"];
  leavesAuto: () => boolean;
}): Promise<void> => {
  let was = `AUTO was ${before ?? "unknown"} in the Frame of the proof`;
  try {
    was += `, ${await readAuto(game)} on arrival`;
    if (before !== "on") {
      logger.log(`game restart: ${was}; it is left as it is`);
      return;
    }
    if (leavesAuto()) {
      logger.log(
        `game restart: ${was}; the Run that kept its way home sets it when it has brought the character home`
      );
      return;
    }
    await keepAuto(
      { game, wait: (ms) => delay(ms, token), now: Date.now },
      "on"
    );
    logger.log(`game restart: ${was}, on after the app set it`);
  } catch (error) {
    throwIfStopped(error, token);
    logger.warn(
      `game restart: ${was}, and the app could not see to it - ${errorMessage(error)}`
    );
  }
};
