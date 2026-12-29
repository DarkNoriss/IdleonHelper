// the Cook Script's next steps and the Doubler ranking (#383) for the Advisor, worked
// out off the page's thread (#205): the planner's beam search takes over a
// second on a full Board. How the worker is started, asked and replaced is
// `lib/off-thread.ts`; this gives it the Advisor's jobs.
import { createOffThread } from "@/lib/off-thread";
import type { DoublerInput, DoublerRanking } from "@/shared/sushi/doublers";
import type { NextSteps, NextStepsInput } from "@/shared/sushi/next-steps";
import {
  type PlanAnswer,
  type PlanAnswers,
  type PlanJob,
  runJob,
} from "./plan-jobs";

export type Planner = {
  /** The next steps for `input`, each request answered with its own plan. */
  readonly plan: (input: NextStepsInput) => Promise<NextSteps>;
  /** The Doubler ranking for `input` (ADR 0053). */
  readonly rankDoublers: (input: DoublerInput) => Promise<DoublerRanking>;
  readonly dispose: () => void;
};

export const createPlanner = (): Planner => {
  const { ask, dispose } = createOffThread<PlanJob, PlanAnswer>({
    startWorker: () =>
      new Worker(new URL("./plan-worker.ts", import.meta.url), {
        type: "module",
      }),
    runInPlace: runJob,
  });
  return {
    // A job's answer is of its own kind (`runJob`).
    plan: (input) =>
      ask({ kind: "next-steps", input }) as Promise<PlanAnswers["next-steps"]>,
    rankDoublers: (input) =>
      ask({ kind: "doublers", input }) as Promise<PlanAnswers["doublers"]>,
    dispose,
  };
};

let shared: Planner | null = null;

/** The page's one planner, started on first use. */
export const pagePlanner = (): Planner => (shared ??= createPlanner());
