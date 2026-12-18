import {
  type CancellationToken,
  createCancellationToken,
} from "../utils/cancellation-token";
import type { Game } from "./game";

/** What the Game is bound to: the Run's id and cancellation. */
export type RunBinding = { runId: string; token: CancellationToken };

/** Builds Games for one transport; each adapter (interim, live, replay) provides one. */
export type GameAdapter = {
  create: (run: RunBinding) => Game;
  /** Stops the backend work of one Run. */
  cancel: (runId: string) => void;
};

/** A Run's Game together with the handle to cancel the Run. */
export type GameRun = RunBinding & {
  game: Game;
  cancel: () => void;
};

/**
 * Opens a Game for a Run. The queue engine passes the Queue item's id and
 * token; an ad-hoc Run (dev command server, authoring bench) passes nothing
 * and gets a fresh id and token.
 */
export const openGameRun = (
  adapter: GameAdapter,
  run: Partial<RunBinding> = {}
): GameRun => {
  const runId = run.runId ?? crypto.randomUUID();
  const token = run.token ?? createCancellationToken();
  return {
    runId,
    token,
    game: adapter.create({ runId, token }),
    cancel: () => {
      token.cancel();
      adapter.cancel(runId);
    },
  };
};
