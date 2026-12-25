// The Due list's work off the Bun main thread (ADR 0014). Nothing answers in
// the worker's place: parsing a whole Save and planning hold a thread for up
// to 10 seconds.
import type { CancellationToken } from "../utils/cancellation-token";
import { createPlanningThread } from "../scripts/_shared/planning-thread";
import type {
  DueAnswer,
  DueRequest,
  ListRequest,
  MadePlan,
  PlanRequest,
  RawEntry,
} from "./work-out";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const DUE_LIST_WORKER_FILE = "due-list.worker.js";

export type DueListThread = {
  readonly answer: {
    (request: ListRequest, token: CancellationToken): Promise<RawEntry[]>;
    (request: PlanRequest, token: CancellationToken): Promise<MadePlan>;
  };
  readonly dispose: () => void;
};

export const createDueListThread = (options: {
  readonly workerPath: string | URL;
  readonly log: (level: "warn", msg: string) => void;
}): DueListThread => {
  const { answer, dispose } = createPlanningThread<DueRequest, DueAnswer>({
    ...options,
    answerInPlace: null,
    workerName: "due list",
  });
  // Each request has its own kind of answer.
  return { answer: answer as DueListThread["answer"], dispose };
};
