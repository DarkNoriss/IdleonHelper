// The Research Script's planning, off the Bun main thread (ADR 0014). With no
// worker nothing plans in its place: on a large account a search can take
// seconds, and Stop would wait for it.

import type {
  BuyPlan,
  BuyPlanInput,
} from "../../../../shared/research/buy-plan";
import type {
  LensJob,
  LensJobRequest,
} from "../../../../shared/research/lens-job";
import type {
  ShapeJob,
  ShapeJobRequest,
} from "../../../../shared/research/shape-job";
import type { ShapePlanInput } from "../../../../shared/research/shape-plan";
import type { WeekPlan } from "../../../../shared/research/week-plan";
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
  | BuysRequest
  | WeekRequest;

/** Asks what the Research Points go to (#790). */
export type BuysRequest = { job: "buys"; input: BuyPlanInput };

/** Asks for the best layout over 7 days (#787). */
export type WeekRequest = { job: "week"; input: ShapePlanInput };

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

/** The same worker, for the `buy` mode. */
export const createBuyPlanning = (
  options: Options
): PlanningThread<BuysRequest, BuyPlan> =>
  createPlanningThread<BuysRequest, BuyPlan>({
    ...options,
    answerInPlace: null,
  });

/** The same worker, for the best layout. */
export const createWeekPlanning = (
  options: Options
): PlanningThread<WeekRequest, WeekPlan> =>
  createPlanningThread<WeekRequest, WeekPlan>({
    ...options,
    answerInPlace: null,
  });
