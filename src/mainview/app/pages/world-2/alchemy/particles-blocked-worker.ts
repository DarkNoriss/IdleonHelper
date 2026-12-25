// The dashboard's worker for the Particle upgrades: see
// `particles-blocked-off-thread.ts`.
import type { OffThreadRequest } from "@/lib/off-thread";
import { type BlockedJob, readBlocked } from "./particles-blocked-off-thread";

declare const self: Worker;

self.addEventListener(
  "message",
  (event: MessageEvent<OffThreadRequest<BlockedJob>>) => {
    const { id, job } = event.data;
    try {
      self.postMessage({ id, answer: readBlocked(job) });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  }
);
