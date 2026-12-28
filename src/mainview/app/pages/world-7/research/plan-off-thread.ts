// The Research page's plans, worked out off its thread (ADR 0014). They have
// a worker of their own, so a newer Save is read while one is on its way.
import { createOffThread, type OffThread } from "@/lib/off-thread";
import type { PlanAnswer, PlanJobInput } from "@/shared/research/plan";

export type ResearchPlanner = OffThread<PlanJobInput, PlanAnswer>;

export const createResearchPlanner = (): ResearchPlanner =>
  createOffThread<PlanJobInput, PlanAnswer>({
    startWorker: () =>
      new Worker(new URL("./plan-worker.ts", import.meta.url), {
        type: "module",
      }),
    // The best layout takes seconds: the page says that it could not be planned.
    runInPlace: null,
  });

let shared: ResearchPlanner | null = null;

/** The page's one planner, started on first use. */
export const pageResearchPlanner = (): ResearchPlanner =>
  (shared ??= createResearchPlanner());
