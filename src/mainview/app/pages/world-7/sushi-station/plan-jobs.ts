// What the Advisor asks its worker for (ADR 0014): Auto's next steps (#205)
// and the Doubler ranking (#383). The worker runs a job, and so does the
// page's thread when no worker can start.
import { type DoublerInput, rankDoublers } from "@/shared/sushi/doublers";
import { type NextStepsInput, nextSteps } from "@/shared/sushi/next-steps";

export type PlanJob =
  | { readonly kind: "next-steps"; readonly input: NextStepsInput }
  | { readonly kind: "doublers"; readonly input: DoublerInput };

/** The answer each kind of job gets. */
export type PlanAnswers = {
  readonly "next-steps": ReturnType<typeof nextSteps>;
  readonly doublers: ReturnType<typeof rankDoublers>;
};

export type PlanAnswer = PlanAnswers[PlanJob["kind"]];

export const runJob = (job: PlanJob): PlanAnswer =>
  job.kind === "doublers" ? rankDoublers(job.input) : nextSteps(job.input);
