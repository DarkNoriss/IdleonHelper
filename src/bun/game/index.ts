// The Game seam (ADR 0003). Scripts get their Game as `ctx.game`; code that
// runs outside the Queue opens an ad-hoc Run with `createGameRun()`.

import { liveGameAdapter } from "../backend/backend-client";
import { saveHolder } from "../save/save-holder";
import {
  type GameRun,
  type GameRunOptions,
  openGameRun,
  type RunBinding,
} from "./game-run";

export type * from "./game";
export { isTarget } from "./game";
export * from "./game-defaults";
export { GameError, isCancellation } from "./protocol";
export type {
  GameAdapter,
  GameRun,
  GameRunOptions,
  RunBinding,
} from "./game-run";

/**
 * Opens a Game for a Queue Run (pass its binding) or an ad-hoc Run (pass
 * nothing). Its Save comes from the main process's Save holder. Pass
 * `recordTo` to record the Run into that folder.
 */
export const createGameRun = (
  run?: Partial<RunBinding>,
  options?: GameRunOptions
): GameRun =>
  openGameRun({ ...liveGameAdapter, save: () => saveHolder }, run, options);
