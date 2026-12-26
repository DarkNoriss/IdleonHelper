// The Alchemy Script's planning, off the Bun main thread (ADR 0014). With no
// worker nothing plans in its place: Stop would wait for the plan.

import {
  createPlanningThread,
  type PlanningThread,
} from "../../_shared/planning-thread";
import type { AlchemyAnswer, AlchemyRequest } from "./planning-job";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const PLANNING_WORKER_FILE = "alchemy-planning.worker.js";

export const createAlchemyPlanning = (options: {
  readonly workerPath: string | URL;
  readonly log: (level: "warn", msg: string) => void;
}): PlanningThread<AlchemyRequest, AlchemyAnswer> =>
  createPlanningThread({ ...options, answerInPlace: null });
