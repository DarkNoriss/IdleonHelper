// The Alchemy page's worker: see `day-off-thread.ts`.
import type { OffThreadRequest } from "@/lib/off-thread";
import { type DayJob, readDay } from "./day-glance";

declare const self: Worker;

self.addEventListener(
  "message",
  (event: MessageEvent<OffThreadRequest<DayJob>>) => {
    const { id, job } = event.data;
    try {
      self.postMessage({ id, answer: readDay(job) });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  }
);
