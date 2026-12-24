// The Minehead Script's planning thread (ADR 0014, 0074): the Play rule of a
// Turn, the chance to win and what to buy, asked by `planning-thread.ts` so the
// Bun main thread stays free to hear Stop.
import { errorMessage } from "@/shared/error-message";
import {
  answerMinehead,
  type MineheadRequest,
} from "@/shared/minehead/planning";
import type {
  PlanningMessage,
  PlanningReply,
} from "../scripts/_shared/planning-thread";

// Bun's worker global scope; bun-types does not declare it.
declare var self: Worker;

if (Bun.isMainThread) {
  throw new Error("minehead-planning.worker must be spawned as a Worker");
}

self.addEventListener(
  "message",
  ({
    data: { id, request },
  }: MessageEvent<PlanningMessage<MineheadRequest>>) => {
    let reply: PlanningReply<unknown>;
    try {
      reply = { id, answer: answerMinehead(request) };
    } catch (error) {
      reply = { id, error: errorMessage(error) };
    }
    self.postMessage(reply);
  }
);
