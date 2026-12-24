// The Minehead page's planner thread: see `plan-off-thread.ts`.
import type { OffThreadRequest } from "@/lib/off-thread";
import {
  answerMinehead,
  type MineheadRequest,
} from "@/shared/minehead/planning";

declare const self: Worker;

self.addEventListener(
  "message",
  (event: MessageEvent<OffThreadRequest<MineheadRequest>>) => {
    const { id, job } = event.data;
    try {
      self.postMessage({ id, answer: answerMinehead(job) });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  }
);
