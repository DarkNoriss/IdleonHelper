// The Advisor's planner thread (#205): Auto's next steps run the planner's
// beam search, over a second on a full Board, and the Doubler ranking takes
// about 50 ms (#383), so the page asks this worker and stays free to paint.
// See `plan-off-thread.ts`.
import { type PlanJob, runJob } from "./plan-jobs";

export type PlanRequest = {
  readonly id: number;
  readonly job: PlanJob;
};

declare const self: Worker;

self.addEventListener("message", (event: MessageEvent<PlanRequest>) => {
  const { id, job } = event.data;
  try {
    self.postMessage({ id, answer: runJob(job) });
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
});
