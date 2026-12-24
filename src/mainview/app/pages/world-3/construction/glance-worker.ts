// The Construction page's worker: see `glance-off-thread.ts`.
import type { OffThreadRequest } from "@/lib/off-thread";
import { type GlanceJob, readGlance } from "./glance";

declare const self: Worker;

self.addEventListener(
  "message",
  (event: MessageEvent<OffThreadRequest<GlanceJob>>) => {
    const { id, job } = event.data;
    try {
      self.postMessage({
        id,
        answer: readGlance(job.rawJson, job.trimmedSeen),
      });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  }
);
