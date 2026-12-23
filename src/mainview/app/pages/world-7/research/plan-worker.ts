// The Research page's planner thread: see `plan-off-thread.ts`.
import type { OffThreadRequest } from "@/lib/off-thread";
import type { ShapePlanInput } from "@/shared/research/shape-plan";
import { planJob } from "./plan-job";

declare const self: Worker;

self.addEventListener(
  "message",
  (event: MessageEvent<OffThreadRequest<ShapePlanInput>>) => {
    const { id, job } = event.data;
    try {
      self.postMessage({ id, answer: planJob(job) });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  }
);
