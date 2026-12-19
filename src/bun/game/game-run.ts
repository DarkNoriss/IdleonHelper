import {
  type CancellationToken,
  createCancellationToken,
} from "../utils/cancellation-token";
import type { Game } from "./game";
import { recordGame } from "./record-game";

/** What the Game is bound to: the Run's id and cancellation. */
export type RunBinding = { runId: string; token: CancellationToken };

/** Builds Games for one transport; each adapter (live, replay) provides one. */
export type GameAdapter = {
  create: (run: RunBinding) => Game;
  /** Stops the backend work of one Run. */
  cancel: (runId: string) => void;
};

/** A Run's Game together with the handle to cancel the Run. */
export type GameRun = RunBinding & {
  game: Game;
  cancel: () => void;
  /** The Recording folder when the Run is recorded (#196). */
  recording?: string;
  /** Resolves once the Recording on disk is up to date; at once if not recording. */
  saved: () => Promise<void>;
};

export type GameRunOptions = {
  /**
   * Record the Run into this folder: each look's Frame as a PNG, its
   * Sightings and the input sent, in the format the replay adapter reads.
   */
  recordTo?: string;
};

/**
 * Opens a Game for a Run. The queue engine passes the Queue item's id as the
 * Run id and gets a fresh token; an ad-hoc Run (dev command server, authoring
 * bench) passes nothing and gets a fresh id and token.
 */
export const openGameRun = (
  adapter: GameAdapter,
  run: Partial<RunBinding> = {},
  options: GameRunOptions = {}
): GameRun => {
  const runId = run.runId ?? crypto.randomUUID();
  const token = run.token ?? createCancellationToken();
  const game = adapter.create({ runId, token });
  const recorder =
    options.recordTo === undefined
      ? undefined
      : recordGame(game, options.recordTo);
  return {
    runId,
    token,
    game: recorder?.game ?? game,
    cancel: () => {
      token.cancel();
      adapter.cancel(runId);
    },
    ...(recorder === undefined ? {} : { recording: recorder.folder }),
    saved: recorder?.saved ?? (async () => {}),
  };
};
