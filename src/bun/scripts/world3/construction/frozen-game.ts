// Frozen Frames for Construction Auto: the game goes on, but its Frames stay
// as they were. A live game never shows byte-identical Frames for long, so
// after a few clicks that changed nothing at all in the Frame no more input
// goes out (ADR 0012).

import type { Game } from "../../../game/game";
import { FrozenFrames } from "../../_shared/back-off";

const STILL_INPUTS = 3;

/** The game with every read and input of this Script watched. */
export const watchFrozen = (game: Game): Game => {
  let last: string | undefined;
  /** An input went out since the last read. */
  let isSent = false;
  /** The inputs in a row whose reads all saw the same Frame. */
  let still = 0;
  const saw = <T extends { frame?: string }>(read: T): T => {
    const { frame } = read;
    if (frame === undefined) {
      return read;
    }
    if (frame !== last) {
      still = 0;
    } else if (isSent) {
      still++;
    }
    isSent = false;
    last = frame;
    return read;
  };
  const sends = (): void => {
    if (still >= STILL_INPUTS) {
      throw new FrozenFrames(
        `the Frame stays byte-identical after ${still} clicks`
      );
    }
    isSent = true;
  };
  return {
    ...game,
    readSlots: async (...args) => saw(await game.readSlots(...args)),
    readText: async (...args) => saw(await game.readText(...args)),
    readTexts: async (...args) => saw(await game.readTexts(...args)),
    click: async (...args) => {
      sends();
      await game.click(...args);
    },
    drag: async (...args) => {
      sends();
      await game.drag(...args);
    },
  };
};
