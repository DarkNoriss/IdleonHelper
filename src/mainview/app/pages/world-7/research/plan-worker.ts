// The Research page's planner thread: see `plan-off-thread.ts`.
import type { OffThreadRequest } from "@/lib/off-thread";
import { planJob, type PlanJobInput } from "@/shared/research/plan";

declare const self: Worker;

self.addEventListener(
  "message",
  (event: MessageEvent<OffThreadRequest<PlanJobInput>>) => {
    const { id, job } = event.data;
    try {
      self.postMessage({ id, answer: planJob(job) });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  }
);
