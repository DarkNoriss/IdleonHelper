// The look of a Blocked Queue at a game that was called frozen (#459, #482):
// the same process still showing the same Frame is the same Frozen game, and
// needs no look at its buttons. Anything else is a look for a character in
// play. It sends no input.

import type { Game } from "../game/game";
import type { GameControl, StillPicture } from "../game/game-control";
import { createCancellationToken, delay } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import { type InPlayLook, lookInPlay, MOVES_WITHIN_MS } from "./in-play";

export const createBlockedLook = ({
  game,
  control,
}: {
  game: () => Pick<Game, "look">;
  control: Pick<GameControl, "stillPicture">;
}) => {
  /** The proof already logged as false: a look may come more than once. */
  let knownFalse: StillPicture | null = null;

  /** Whether the game of a proof moves again although nobody restarted it. */
  const isFalseProof = async (
    frozen: StillPicture,
    seen: StillPicture
  ): Promise<boolean> => {
    if (
      seen.process.id !== frozen.process.id ||
      seen.process.startedAt !== frozen.process.startedAt
    ) {
      return false;
    }
    // One changed Frame is no movement: the player may have resized the window.
    await delay(MOVES_WITHIN_MS, createCancellationToken());
    return (await control.stillPicture()).frame !== seen.frame;
  };

  /** `frozen` is the last look of the proof; null when there was none. */
  return async (frozen: StillPicture | null): Promise<InPlayLook> => {
    if (frozen !== null && frozen !== knownFalse) {
      const seen = await control.stillPicture();
      if (
        seen.frame === frozen.frame &&
        seen.process.id === frozen.process.id &&
        seen.process.startedAt === frozen.process.startedAt
      ) {
        return { inPlay: false, because: "still", picture: seen };
      }
      if (await isFalseProof(frozen, seen)) {
        knownFalse = frozen;
        logger.error(
          "freeze check: FALSE PROOF - the game called frozen moves again and nobody restarted it"
        );
      }
    }
    return lookInPlay({ game: game(), control });
  };
};
