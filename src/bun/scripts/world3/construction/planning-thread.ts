// The Construction Script's planning, off the Bun main thread (ADR 0014). With
// no worker nothing plans in its place: a plan takes about 5 seconds, and Stop
// would wait for it.

import {
  createPlanningThread,
  type PlanningThread,
} from "../../_shared/planning-thread";
import type { BoardJob, BoardRequest } from "./board-job";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const PLANNING_WORKER_FILE = "construction-planning.worker.js";

export const createConstructionPlanning = (options: {
  readonly workerPath: string | URL;
  readonly log: (level: "warn", msg: string) => void;
}): PlanningThread<BoardRequest, BoardJob> =>
  createPlanningThread<BoardRequest, BoardJob>({
    ...options,
    answerInPlace: null,
  });
