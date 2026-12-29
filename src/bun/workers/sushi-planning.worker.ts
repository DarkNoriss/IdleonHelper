// The Sushi Station's planning thread (#258, ADR 0014): the planner, the
// Record hold's forecast and the Cook Script's next steps, asked by
// `planning-thread.ts` so the Bun main thread stays free to hear Stop.
import { answerPlanning, type PlanningRequest } from "@/shared/sushi/planning";
import type {
  PlanningMessage,
  PlanningReply,
} from "../scripts/_shared/planning-thread";

// Bun's worker global scope; bun-types does not declare it.
declare var self: Worker;

if (Bun.isMainThread) {
  throw new Error("sushi-planning.worker must be spawned as a Worker");
}

self.addEventListener(
  "message",
  ({
    data: { id, request },
  }: MessageEvent<PlanningMessage<PlanningRequest>>) => {
    let reply: PlanningReply<unknown>;
    try {
      reply = { id, answer: answerPlanning(request) };
    } catch (error) {
      reply = {
        id,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    self.postMessage(reply);
  }
);
