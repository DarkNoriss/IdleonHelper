// The Advisor's planner thread (#205): Auto's next steps run the planner's
// beam search, over a second on a full Board, so the page asks this worker
// and stays free to paint. See `plan-off-thread.ts`.
import { type NextStepsInput, nextSteps } from "@/shared/sushi/next-steps";

export type PlanRequest = {
  readonly id: number;
  readonly input: NextStepsInput;
};

declare const self: Worker;

self.addEventListener("message", (event: MessageEvent<PlanRequest>) => {
  const { id, input } = event.data;
  try {
    self.postMessage({ id, plan: nextSteps(input) });
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
});
