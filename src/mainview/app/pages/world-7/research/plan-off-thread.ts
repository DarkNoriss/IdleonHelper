// The Research page's plans, worked out off its thread (ADR 0014). They have
// a worker of their own, so a newer Save is read while one is on its way.
import { createOffThread, type OffThread } from "@/lib/off-thread";
import type { ShapePlanInput } from "@/shared/research/shape-plan";
import { type LensAnswer, planJob } from "./plan-job";

export type ResearchPlanner = OffThread<ShapePlanInput, LensAnswer>;

export const createResearchPlanner = (): ResearchPlanner =>
  createOffThread<ShapePlanInput, LensAnswer>({
    startWorker: () =>
      new Worker(new URL("./plan-worker.ts", import.meta.url), {
        type: "module",
      }),
    runInPlace: planJob,
  });

let shared: ResearchPlanner | null = null;

/** The page's one planner, started on first use. */
export const pageResearchPlanner = (): ResearchPlanner =>
  (shared ??= createResearchPlanner());
