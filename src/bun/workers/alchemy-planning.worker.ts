// The Alchemy Script's planning thread (ADR 0014, #699), asked by
// `planning-thread.ts` so the Bun main thread stays free to hear Stop.
import { errorMessage } from "@/shared/error-message";
import type {
  PlanningMessage,
  PlanningReply,
} from "../scripts/_shared/planning-thread";
import {
  type AlchemyAnswer,
  type AlchemyRequest,
  answerAlchemy,
} from "../scripts/world2/alchemy/planning-job";

// Bun's worker global scope; bun-types does not declare it.
declare var self: Worker;

if (Bun.isMainThread) {
  throw new Error("alchemy-planning.worker must be spawned as a Worker");
}

self.addEventListener(
  "message",
  ({
    data: { id, request },
  }: MessageEvent<PlanningMessage<AlchemyRequest>>) => {
    let reply: PlanningReply<AlchemyAnswer>;
    try {
      reply = { id, answer: answerAlchemy(request) };
    } catch (error) {
      reply = { id, error: errorMessage(error) };
    }
    self.postMessage(reply);
  }
);
