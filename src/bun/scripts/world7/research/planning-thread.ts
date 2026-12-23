// The Research Script's planning, off the Bun main thread (ADR 0014). With no
// worker nothing plans in its place: on a large account a search can take
// seconds, and Stop would wait for it.

import type {
  LensJob,
  LensJobRequest,
} from "../../../../shared/research/lens-job";
import {
  createPlanningThread,
  type PlanningThread,
} from "../../_shared/planning-thread";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const PLANNING_WORKER_FILE = "research-planning.worker.js";

export type ResearchPlanning = PlanningThread<LensJobRequest, LensJob>;

export const createResearchPlanning = (options: {
  readonly workerPath: string | URL;
  readonly log: (level: "warn", msg: string) => void;
}): ResearchPlanning =>
  createPlanningThread<LensJobRequest, LensJob>({
    ...options,
    answerInPlace: null,
  });
