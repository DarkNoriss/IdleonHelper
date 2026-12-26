// The Alchemy Script's planning, off the Bun main thread (ADR 0014). With no
// worker nothing plans in its place: Stop would wait for the plan.

import type { CancellationToken } from "../../../utils/cancellation-token";
import { createPlanningThread } from "../../_shared/planning-thread";
import type { AlchemyAnswer, AlchemyRequest, AnswerTo } from "./planning-job";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const PLANNING_WORKER_FILE = "alchemy-planning.worker.js";

export type AlchemyPlanning = {
  answer: <Request extends AlchemyRequest>(
    request: Request,
    token: CancellationToken
  ) => Promise<AnswerTo<Request>>;
  dispose: () => void;
};

export const createAlchemyPlanning = (options: {
  readonly workerPath: string | URL;
  readonly log: (level: "warn", msg: string) => void;
}): AlchemyPlanning => {
  const { answer, dispose } = createPlanningThread<
    AlchemyRequest,
    AlchemyAnswer
  >({ ...options, answerInPlace: null });
  // The worker answers each request with `answerAlchemy`.
  return { answer: answer as AlchemyPlanning["answer"], dispose };
};
