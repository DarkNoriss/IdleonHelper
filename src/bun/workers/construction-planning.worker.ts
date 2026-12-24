// The Construction Script's planning thread (ADR 0014, #519): the Cog board
// plan and its drags, asked by `planning-thread.ts` so the Bun main thread
// stays free to hear Stop.
import { errorMessage } from "@/shared/error-message";
import type {
  PlanningMessage,
  PlanningReply,
} from "../scripts/_shared/planning-thread";
import {
  boardJob,
  type BoardJob,
  type BoardRequest,
} from "../scripts/world3/construction/board-job";

// Bun's worker global scope; bun-types does not declare it.
declare var self: Worker;

if (Bun.isMainThread) {
  throw new Error("construction-planning.worker must be spawned as a Worker");
}

self.addEventListener(
  "message",
  ({ data: { id, request } }: MessageEvent<PlanningMessage<BoardRequest>>) => {
    let reply: PlanningReply<BoardJob>;
    try {
      reply = { id, answer: boardJob(request) };
    } catch (error) {
      reply = { id, error: errorMessage(error) };
    }
    self.postMessage(reply);
  }
);
