// The Sushi Station's planning, off the Bun main thread (#258, ADR 0014): a
// full Board's plan, Record hold forecast or next steps takes hundreds of ms,
// and the Cook Script plans after every Merge. How the worker is started, asked,
// cancelled and replaced is `_shared/planning-thread.ts`; this gives it the
// station's requests, each with its own answer.

import type { SushiLook, SushiLookRequest } from "@/shared/sushi/look";
import {
  answerPlanning,
  type PlanningAnswer,
  type PlanningRequest,
} from "@/shared/sushi/planning";
import type { CancellationToken } from "../../../utils/cancellation-token";
import {
  createPlanningThread,
  planningInPlace,
  type PlanningThread,
} from "../../_shared/planning-thread";
import type { StationLog } from "./station";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const PLANNING_WORKER_FILE = "sushi-planning.worker.js";

export type SushiPlanning = {
  /** The request's answer; rejects with the cancellation when `token` is cancelled first. */
  readonly answer: <R extends PlanningRequest>(
    request: R,
    token: CancellationToken
  ) => Promise<PlanningAnswer<R>>;
  /** Stops the worker; the Run is over. */
  readonly dispose: () => void;
};

const answerInPlace = (request: PlanningRequest): unknown =>
  answerPlanning(request);

/** Each answer is of its own request's kind (`answerPlanning`). */
const typed = (
  thread: PlanningThread<PlanningRequest, unknown>
): SushiPlanning => ({
  answer: <R extends PlanningRequest>(request: R, token: CancellationToken) =>
    thread.answer(request, token) as Promise<PlanningAnswer<R>>,
  dispose: thread.dispose,
});

/** Plans on the calling thread: the tests' default. */
export const inPlacePlanning: SushiPlanning = typed(
  planningInPlace(answerInPlace)
);

export const createSushiPlanning = (options: {
  readonly workerPath: string | URL;
  readonly log: StationLog;
}): SushiPlanning => typed(createPlanningThread({ ...options, answerInPlace }));

/** The same worker, for the Dashboard alerts (#822). Nothing answers in its
 *  place: the next Save is another try. */
export const createSushiLookThread = (options: {
  readonly workerPath: string | URL;
  readonly log: (level: "warn", msg: string) => void;
}): PlanningThread<SushiLookRequest, SushiLook> =>
  createPlanningThread<SushiLookRequest, SushiLook>({
    ...options,
    answerInPlace: null,
    workerName: "Sushi Dashboard alerts",
  });
