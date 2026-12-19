// The Game seam (ADR 0003). Scripts get their Game as `ctx.game`; code that
// runs outside the Queue opens an ad-hoc Run with `createGameRun()`.

import { liveGameAdapter, liveProbe } from "../backend/backend-client";
import { saveHolder } from "../save/save-holder";
import {
  type GameRun,
  type GameRunOptions,
  openGameRun,
  type RunBinding,
} from "./game-run";
import type { Probe, ProbeOptions } from "./probe";

export type * from "./game";
export { isTarget } from "./game";
export * from "./game-defaults";
export { callProbe, isInputProbe, isProbeOp } from "./probe";
export type {
  Probe,
  ProbeLook,
  ProbeOp,
  ProbeOptions,
  TemplateRequest,
  TemplateResult,
} from "./probe";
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

/** An ad-hoc Run for one Probe, with the Probe calls bound to it. */
export type ProbeRun = GameRun & { probe: Probe };

/**
 * Opens an ad-hoc Run for a Probe (ADR 0006) through the Game run factory;
 * with `frame`, its reads work on that saved Frame file.
 */
export const createProbeRun = (options: ProbeOptions = {}): ProbeRun => {
  const run = openGameRun(liveGameAdapter);
  return { ...run, probe: liveProbe(run, options) };
};
