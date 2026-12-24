// What the app does to the game itself, beside the Game: the ops for a Frozen
// game. They are on the wire only. The Game seam and the Probes do not have
// them, so no Script and no agent can reach them (#460). The engine's modules
// are handed a GameControl; in a test a game sim is one.

import { createCancellationToken } from "../utils/cancellation-token";
import type { RunBinding } from "./game-run";
import type { LiveConnection, PictureStillListener } from "./live-game";
import type {
  ClosedGame,
  NamePlace,
  NameSeen,
  ProvenFreeze,
  StartedGame,
  StillPicture,
} from "./protocol";

export type { PictureStillListener } from "./live-game";
export type {
  ClosedGame,
  GameProcess,
  NamePlace,
  NameSeen,
  PictureStillEvent,
  ProvenFreeze,
  StartedGame,
  StillPicture,
} from "./protocol";

/**
 * The picture of a character's name, kept to compare it later. It shows a
 * player's name, so it holds nothing itself: what the backend needs stays in
 * this module, and logging, publishing or copying one gives nothing away. It
 * holds over a restart of the backend, and is gone with the app.
 */
export type NamePicture = { readonly kind: "name-picture" };

/** None of these uses the input lane; each fails with a `GameError`. */
export type GameControl = {
  /**
   * Hears once when the picture has stood still for 10 s, over every Frame any
   * Run took. Returns the unsubscribe.
   */
  onPictureStill: (listener: PictureStillListener) => () => void;
  /** Takes a fresh Frame: its hash, since when it is the same, and the process. */
  stillPicture: () => Promise<StillPicture>;
  /** The name in the bar at the bottom, on a fresh Frame; null when no bar is there. */
  keepName: () => Promise<NamePicture | null>;
  /**
   * Whether that place shows this very name, on a fresh Frame. Null when no
   * name was kept: then any name there is `other`.
   */
  compareName: (
    name: NamePicture | null,
    place: NamePlace
  ) => Promise<NameSeen>;
  /** Makes the Game window a little larger and puts it back to its size. */
  resizeWindow: () => Promise<void>;
  /**
   * Closes the Frozen game of a proof, after one more look: asks it, then
   * forces it, then ends the child processes that are left, and waits for Steam
   * to let go of it. It closes nothing and fails with `steam-missing` (Steam
   * could not start it again), `no-game-window` (also when another program shows
   * that title), `other-process`, `other-frame` or `no-rights`. `not-closed`:
   * it was forced and is still there.
   *
   * Cancelling the Run stops it only before the game was asked to close. After
   * that it goes on and still answers what became of the game.
   */
  closeGame: (run: RunBinding, proof: ProvenFreeze) => Promise<ClosedGame>;
  /**
   * Asks Steam for the game and answers when its window is there. It never
   * answers Steam. Fails with `steam-missing`, `already-running` (nothing was
   * started), `no-process` (Steam may be asking something) or `no-window`.
   * Cancelling the Run ends the wait; the game may still come.
   */
  startGame: (run: RunBinding) => Promise<StartedGame>;
};

/** The longest each may take in the backend, past the look: CloseLimits and StartLimits of GameSteps.cs. */
const CLOSE_WORK_MS = (10 + 5 + 1.5 + 5 + 30) * 1000;
const START_WORK_MS = (15 * 60 + 3 * 60 + 30) * 1000;

/** The Run id of the ones that belong to no Run; nothing cancels it. */
const RUN_ID = "game-control";

export const createGameControl = (
  backend: Pick<LiveConnection, "request" | "onPictureStill">
): GameControl => {
  const run = { runId: RUN_ID, token: createCancellationToken() };
  /** What each picture shows, as the backend answered it. */
  const shown = new WeakMap<NamePicture, string>();
  return {
    onPictureStill: backend.onPictureStill,
    stillPicture: () => backend.request(run, "stillPicture", {}),
    keepName: async () => {
      const { name } = await backend.request(run, "keepName", {});
      if (name === null) {
        return null;
      }
      const picture: NamePicture = { kind: "name-picture" };
      shown.set(picture, name);
      return picture;
    },
    compareName: async (picture, place) => {
      const name = picture === null ? null : shown.get(picture);
      if (name === undefined) {
        throw new Error("this picture of a name was not kept here");
      }
      const { seen } = await backend.request(run, "compareName", {
        name,
        place,
      });
      return seen;
    },
    resizeWindow: async () => {
      await backend.request(run, "resizeWindow", {});
    },
    closeGame: async (restart, { process, frame }) =>
      backend.request(restart, "closeGame", { process, frame }, CLOSE_WORK_MS),
    startGame: async (restart) =>
      backend.request(restart, "startGame", {}, START_WORK_MS),
  };
};
