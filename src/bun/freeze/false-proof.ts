// A false proof (#482): the app called the game frozen, and it moves again
// although nobody restarted it. Whoever looks at a game after its proof says
// so here, and one proof is logged once.

import type {
  GameControl,
  GameProcess,
  StillPicture,
} from "../game/game-control";
import { createCancellationToken, delay } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import { MOVES_WITHIN_MS } from "./timing";

/** Whether both are the same start of the game. */
export const isSameStart = (a: GameProcess, b: GameProcess): boolean =>
  a.id === b.id && a.startedAt === b.startedAt;

export type FalseProofs = ReturnType<typeof createFalseProofs>;

export const createFalseProofs = (
  control: Pick<GameControl, "stillPicture">
) => {
  let known: StillPicture | null = null;

  /** The game of that process was seen to move after the proof. */
  const moves = (proven: StillPicture, process: GameProcess): void => {
    if (proven !== known && isSameStart(process, proven.process)) {
      known = proven;
      logger.error(
        "freeze check: FALSE PROOF - the game called frozen moves again and nobody restarted it"
      );
    }
  };

  return {
    moves,

    isKnown: (proven: StillPicture): boolean => proven === known,

    /**
     * `seen` is not the Frame of the proof. One changed Frame is no movement,
     * because the player may have resized the window: this takes another, and
     * fails when there is none.
     */
    changed: async (
      proven: StillPicture,
      seen: StillPicture
    ): Promise<void> => {
      if (proven === known || !isSameStart(seen.process, proven.process)) {
        return;
      }
      await delay(MOVES_WITHIN_MS, createCancellationToken());
      const { frame, process } = await control.stillPicture();
      if (frame !== seen.frame) {
        moves(proven, process);
      }
    },
  } as const;
};
