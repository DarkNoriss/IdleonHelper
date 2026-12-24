// The Research Script's planning, off the Bun main thread (ADR 0014). With no
// worker nothing plans in its place: on a large account a search can take
// seconds, and Stop would wait for it.

import type {
  ForecastInput,
  ResearchForecast,
} from "../../../../shared/research/forecast";
import type {
  LensJob,
  LensJobRequest,
} from "../../../../shared/research/lens-job";
import type {
  PlanAnswer,
  PlanJobInput,
} from "../../../../shared/research/plan";
import type {
  ShapeJob,
  ShapeJobRequest,
} from "../../../../shared/research/shape-job";
import type { CancellationToken } from "../../../utils/cancellation-token";
import {
  createPlanningThread,
  type PlanningThread,
} from "../../_shared/planning-thread";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const PLANNING_WORKER_FILE = "research-planning.worker.js";

/** All that the worker answers. */
export type ResearchRequest =
  | LensJobRequest
  | ShapeJobRequest
  | { job: "plan"; input: PlanJobInput }
  | { job: "forecast"; input: ForecastInput };

type Options = {
  readonly workerPath: string | URL;
  readonly log: (level: "warn", msg: string) => void;
};

export type ResearchPlanning = PlanningThread<LensJobRequest, LensJob>;

export const createResearchPlanning = (options: Options): ResearchPlanning =>
  createPlanningThread<LensJobRequest, LensJob>({
    ...options,
    answerInPlace: null,
  });

/** The same worker, for the `shapes` mode (#415). */
export const createShapePlanning = (
  options: Options
): PlanningThread<ShapeJobRequest, ShapeJob> =>
  createPlanningThread<ShapeJobRequest, ShapeJob>({
    ...options,
    answerInPlace: null,
  });

/** One worker for all that Research Auto asks in a Run (#420). */
export const createAutoPlanning = (
  options: Options,
  token: CancellationToken
) => {
  const thread = createPlanningThread<ResearchRequest, unknown>({
    ...options,
    answerInPlace: null,
  });
  const ask = <Answer>(request: ResearchRequest): Promise<Answer> =>
    thread.answer(request, token) as Promise<Answer>;
  return {
    plan: (input: PlanJobInput) => ask<PlanAnswer>({ job: "plan", input }),
    forecast: (input: ForecastInput) =>
      ask<ResearchForecast>({ job: "forecast", input }),
    lensJob: (request: LensJobRequest) => ask<LensJob>(request),
    shapeJob: (request: ShapeJobRequest) => ask<ShapeJob>(request),
    dispose: thread.dispose,
  };
};
