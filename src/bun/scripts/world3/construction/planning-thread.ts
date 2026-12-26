// The Construction Script's planning, off the Bun main thread (ADR 0014). With
// no worker nothing plans in its place: a plan takes 5 to 10 seconds, and Stop
// would wait for it.

import type { CancellationToken } from "../../../utils/cancellation-token";
import { createPlanningThread } from "../../_shared/planning-thread";
import type {
  After,
  AfterRequest,
  Look,
  LookRequest,
  Order,
  OrderRequest,
} from "./auto-look";
import type { BoardJob, BoardRequest } from "./board-job";
import type { HuntLook, HuntLookRequest } from "./hunt-look";
import type { ConstructionAnswer, ConstructionRequest } from "./planning-job";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const PLANNING_WORKER_FILE = "construction-planning.worker.js";

type Answer = {
  (request: BoardRequest, token: CancellationToken): Promise<BoardJob>;
  (request: LookRequest, token: CancellationToken): Promise<Look>;
  (request: HuntLookRequest, token: CancellationToken): Promise<HuntLook>;
  (request: OrderRequest, token: CancellationToken): Promise<Order>;
  (request: AfterRequest, token: CancellationToken): Promise<After>;
};
export type ConstructionPlanning = {
  readonly answer: Answer;
  /** Stops the worker; the Run is over. */
  readonly dispose: () => void;
};

export const createConstructionPlanning = (options: {
  readonly workerPath: string | URL;
  readonly log: (level: "warn", msg: string) => void;
}): ConstructionPlanning => {
  const { answer, dispose } = createPlanningThread<
    ConstructionRequest,
    ConstructionAnswer
  >({ ...options, answerInPlace: null });
  // Each request has its own kind of answer.
  return { answer: answer as ConstructionPlanning["answer"], dispose };
};
