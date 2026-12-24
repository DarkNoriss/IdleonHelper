// The Construction page's planner thread: see `plan-off-thread.ts`.
import type { OffThreadRequest } from "@/lib/off-thread";
import { type BoardPlanJob, planBoard } from "./plan-job";

declare const self: Worker;

self.addEventListener(
  "message",
  (event: MessageEvent<OffThreadRequest<BoardPlanJob>>) => {
    const { id, job } = event.data;
    try {
      self.postMessage({ id, answer: planBoard(job) });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  }
);
