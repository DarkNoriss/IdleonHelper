// The Game seam (ADR 0003). Scripts get their Game as `ctx.game`; code that
// runs outside the Queue opens an ad-hoc Run with `createGameRun()`.

import { errorMessage } from "../../shared/error-message";
import { sendCommand } from "../backend/backend-client";
import { backendCommand } from "../backend/backend-command";
import { assetsDir } from "../paths";
import { logger } from "../utils/logger";
import {
  type GameAdapter,
  type GameRun,
  openGameRun,
  type RunBinding,
} from "./game-run";
import { createInterimGame } from "./interim-game";

export type * from "./game";
export { isTarget } from "./game";
export * from "./game-defaults";
export type { GameAdapter, GameRun, RunBinding } from "./game-run";

/** Interim transport: today's backend verbs. #194 swaps in the stdio adapter. */
const interimAdapter: GameAdapter = {
  create: ({ token }) =>
    createInterimGame({
      token,
      send: sendCommand,
      assetsDir,
      log: (message) => logger.log(message),
    }),
  // Today's backend can only stop everything; one Run runs at a time.
  cancel: () => {
    backendCommand.stop().catch((error) => {
      logger.error(`game: backend stop failed - ${errorMessage(error)}`);
    });
  },
};

/** Opens a Game for a Queue Run (pass its binding) or an ad-hoc Run (pass nothing). */
export const createGameRun = (run?: Partial<RunBinding>): GameRun =>
  openGameRun(interimAdapter, run);
