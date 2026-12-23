// The Research page's plans, worked out off its thread (ADR 0014). They have
// a worker of their own, so a newer Save is read while one is on its way.
import { createOffThread, type OffThread } from "@/lib/off-thread";
import type { LensPlanInput } from "@/shared/research/lens-plan";
import { type PlanAnswer, planJob } from "./plan-job";

export type ResearchPlanner = OffThread<LensPlanInput, PlanAnswer>;

export const createResearchPlanner = (): ResearchPlanner =>
  createOffThread<LensPlanInput, PlanAnswer>({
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
