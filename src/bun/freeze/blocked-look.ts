// The look of a Blocked Queue at the game (#459, #461, #482): the same process
// still showing the Frame of the proof is the same Frozen game, and needs no
// look at its buttons. Anything else is a look for a character in play, and
// for the one the game froze with when that is known. It sends no input.

import type { Game } from "../game/game";
import type {
  GameControl,
  GameProcess,
  StillPicture,
} from "../game/game-control";
import { createCancellationToken, delay } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import { type InPlayLook, lookInPlay, MOVES_WITHIN_MS } from "./in-play";
import { compareInBar, type KeptCharacter } from "./kept-character";

/** The game that blocked the Queue, as far as it is known. */
export type FrozenGame = {
  /** Which start of the game it was. */
  readonly process: GameProcess;
  /** The last look of the proof; null without a proof. */
  readonly proven: StillPicture | null;
  /** Who was in play; null when nothing of it was kept, or no longer is. */
  readonly character: KeptCharacter | null;
  /**
   * The start of the game the app itself made without a picture of the name to
   * compare, until the Players screen has shown who is in play (#461). A look
   * without input cannot tell, so there the player decides.
   */
  readonly unsureIn?: GameProcess;
};

export type BlockedLook =
  | {
      inPlay: true;
      picture: StillPicture;
      /** Unknown when no name was kept: then any character will do. */
      character: "same" | "unknown";
    }
  | Extract<InPlayLook, { inPlay: false }>
  /** In play, but the bar does not show the kept name. */
  | { inPlay: false; because: "other-character"; picture: StillPicture };

/** Whether both are the same start of the game. */
export const isSameStart = (a: GameProcess, b: GameProcess): boolean =>
  a.id === b.id && a.startedAt === b.startedAt;

export const createBlockedLook = ({
  game,
  control,
}: {
  game: () => Pick<Game, "look">;
  control: Pick<GameControl, "stillPicture" | "compareName">;
}) => {
  /** The proof already logged as false: a look may come more than once. */
  let knownFalse: StillPicture | null = null;

  /** Whether the game of a proof moves again although nobody restarted it. */
  const isFalseProof = async (
    frozen: StillPicture,
    seen: StillPicture
  ): Promise<boolean> => {
    if (!isSameStart(seen.process, frozen.process)) {
      return false;
    }
    // One changed Frame is no movement: the player may have resized the window.
    await delay(MOVES_WITHIN_MS, createCancellationToken());
    return (await control.stillPicture()).frame !== seen.frame;
  };

  return async (frozen: FrozenGame | null): Promise<BlockedLook> => {
    const proven = frozen?.proven ?? null;
    if (proven !== null && proven !== knownFalse) {
      const seen = await control.stillPicture();
      if (
        seen.frame === proven.frame &&
        isSameStart(seen.process, proven.process)
      ) {
        return { inPlay: false, because: "still", picture: seen };
      }
      if (await isFalseProof(proven, seen)) {
        knownFalse = proven;
        logger.error(
          "freeze check: FALSE PROOF - the game called frozen moves again and nobody restarted it"
        );
      }
    }
    const look = await lookInPlay({ game: game(), control });
    if (!look.inPlay) {
      return look;
    }
    const name = frozen?.character?.name ?? null;
    if (
      frozen?.unsureIn !== undefined &&
      isSameStart(frozen.unsureIn, look.picture.process)
    ) {
      return {
        inPlay: false,
        because: "other-character",
        picture: look.picture,
      };
    }
    if (name === null) {
      return { ...look, character: "unknown" };
    }
    // A bar that cannot be seen is not sure either: the player decides.
    return (await compareInBar(control, name)) === "same"
      ? { ...look, character: "same" }
      : { inPlay: false, because: "other-character", picture: look.picture };
  };
};
