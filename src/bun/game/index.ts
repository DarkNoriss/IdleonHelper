// The Game seam (ADR 0003). Scripts get their Game as `ctx.game`; code that
// runs outside the Queue opens an ad-hoc Run with `createGameRun()`.

import { liveGameAdapter } from "../backend/backend-client";
import type { Game } from "./game";
import { type GameRun, openGameRun, type RunBinding } from "./game-run";

export type * from "./game";
export { isTarget } from "./game";
export * from "./game-defaults";
export type { GameAdapter, GameRun, RunBinding } from "./game-run";

/** Opens a Game for a Queue Run (pass its binding) or an ad-hoc Run (pass nothing). */
export const createGameRun = (run?: Partial<RunBinding>): GameRun =>
  openGameRun(liveGameAdapter, run);

/** A Game bound to an existing Run, for the `backendCommand` shim. */
export const gameFor = (run: RunBinding): Game => liveGameAdapter.create(run);

/** Stops the backend work of one Run. */
export const cancelRun = (runId: string): void => liveGameAdapter.cancel(runId);
