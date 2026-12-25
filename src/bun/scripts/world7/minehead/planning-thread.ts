// The Minehead Script's planning, off the Bun main thread (ADR 0014, 0074).
// Nothing plans in the worker's place: without it nothing is bought and no
// Minehead game is started. If it dies in a game and does not start again, the
// last Play rule stands to the end of that game.

import type { BuyPlan, BuyPlanInput } from "@/shared/minehead/buy-plan";
import type { GameKit, MineheadGame } from "@/shared/minehead/game";
import type {
  MineheadAnswer,
  MineheadRequest,
} from "@/shared/minehead/planning";
import type { ChanceToWin } from "@/shared/minehead/play-rule";
import type { PlayRule } from "@/shared/minehead/simulator";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { createPlanningThread } from "../../_shared/planning-thread";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const PLANNING_WORKER_FILE = "minehead-planning.worker.js";

/** The Play rules of one Minehead game. */
export type GamePlanning = {
  /**
   * The Play rule for the Turn the game is in. Ask it once before START: only
   * then is there an answer to fall back on. Rejects with a
   * `WorkerUnavailableError` when there is no worker and no answer yet.
   */
  readonly playRule: (kit: GameKit, game: MineheadGame) => Promise<PlayRule>;
};

export type MineheadPlanning = {
  /** Rejects with a `WorkerUnavailableError` without a worker, as does
   *  `chance`: then nothing is bought. */
  readonly buys: (input: BuyPlanInput) => Promise<BuyPlan | null>;
  /** @param hp - The Opponent's, in base damages. */
  readonly chance: (kit: GameKit, hp: number) => Promise<ChanceToWin>;
  /** In base damages. */
  readonly strength: (kit: GameKit) => Promise<number>;
  /** For one game: a new game forgets the last answer. */
  readonly forGame: () => GamePlanning;
  /** Stops the worker; the Run is over. */
  readonly dispose: () => void;
};

export const createMineheadPlanning = (
  options: {
    readonly workerPath: string | URL;
    readonly log: (level: "warn", msg: string) => void;
  },
  token: CancellationToken
): MineheadPlanning => {
  const start = () =>
    createPlanningThread<MineheadRequest, unknown>({
      ...options,
      answerInPlace: null,
    });
  let thread = start();
  let restarted = false;
  let disposed = false;

  const ask = async <Request extends MineheadRequest>(
    request: Request
  ): Promise<MineheadAnswer<Request>> => {
    const asked = thread;
    try {
      return (await asked.answer(request, token)) as MineheadAnswer<Request>;
    } catch (error) {
      if (!(error instanceof WorkerUnavailableError) || disposed) {
        throw error;
      }
      // It died. One new worker for the Run, however many asked the old one
      if (thread === asked) {
        if (restarted) {
          throw error;
        }
        restarted = true;
        asked.dispose();
        thread = start();
      }
      return (await thread.answer(request, token)) as MineheadAnswer<Request>;
    }
  };

  return {
    buys: (input) => ask({ job: "buys", input }),
    chance: (kit, hp) => ask({ job: "chance", kit, hp }),
    strength: (kit) => ask({ job: "strength", kit }),
    forGame: () => {
      let last: PlayRule | null = null;
      return {
        playRule: async (kit, game) => {
          try {
            last = await ask({ job: "playRule", kit, game });
          } catch (error) {
            if (!(error instanceof WorkerUnavailableError) || last === null) {
              throw error;
            }
            options.log(
              "warn",
              "no new Play rule without the planning worker, so the last one stands"
            );
          }
          return last;
        },
      };
    },
    dispose: () => {
      disposed = true;
      thread.dispose();
    },
  };
};
