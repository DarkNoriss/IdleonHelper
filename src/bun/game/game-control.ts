// What the app does to the game itself, beside the Game: the ops for a Frozen
// game. They are on the wire only. The Game seam and the Probes do not have
// them, so no Script and no agent can reach them (#460). The engine's modules
// are handed a GameControl; in a test a game sim is one.

import { createCancellationToken } from "../utils/cancellation-token";
import type { LiveConnection, PictureStillListener } from "./live-game";
import type { StillPicture } from "./protocol";

export type { PictureStillListener } from "./live-game";
export type { GameProcess, PictureStillEvent, StillPicture } from "./protocol";

/** None of these uses the input lane; each fails with a `GameError`. */
export type GameControl = {
  /**
   * Hears once when the picture has stood still for 10 s, over every Frame any
   * Run took. Returns the unsubscribe.
   */
  onPictureStill: (listener: PictureStillListener) => () => void;
  /** Takes a fresh Frame: its hash, since when it is the same, and the process. */
  stillPicture: () => Promise<StillPicture>;
  /** Makes the Game window a little larger and puts it back to its size. */
  resizeWindow: () => Promise<void>;
};

/** Their own Run id, which nothing cancels. */
const RUN_ID = "game-control";

export const createGameControl = (
  backend: Pick<LiveConnection, "request" | "onPictureStill">
): GameControl => {
  const run = { runId: RUN_ID, token: createCancellationToken() };
  return {
    onPictureStill: backend.onPictureStill,
    stillPicture: () => backend.request(run, "stillPicture", {}),
    resizeWindow: async () => {
      await backend.request(run, "resizeWindow", {});
    },
  };
};
