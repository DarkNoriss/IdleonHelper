// The Construction page's worker: see `glance-off-thread.ts`.
import type { OffThreadRequest } from "@/lib/off-thread";
import { readGlance } from "./glance";

declare const self: Worker;

self.addEventListener(
  "message",
  (event: MessageEvent<OffThreadRequest<string>>) => {
    const { id, job } = event.data;
    try {
      self.postMessage({ id, answer: readGlance(job) });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  }
);
