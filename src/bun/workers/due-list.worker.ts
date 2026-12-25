// The Due list's thread (#674, ADR 0014): it reads the whole Save and makes the
// plans that say what is due, asked by `due-list-thread.ts`.
import { errorMessage } from "@/shared/error-message";
import {
  answerDue,
  type DueAnswer,
  type DueRequest,
} from "../due-list/work-out";
import type {
  PlanningMessage,
  PlanningReply,
} from "../scripts/_shared/planning-thread";

// Bun's worker global scope; bun-types does not declare it.
declare var self: Worker;

if (Bun.isMainThread) {
  throw new Error("due-list.worker must be spawned as a Worker");
}

self.addEventListener(
  "message",
  ({ data: { id, request } }: MessageEvent<PlanningMessage<DueRequest>>) => {
    let reply: PlanningReply<DueAnswer>;
    try {
      reply = { id, answer: answerDue(request) };
    } catch (error) {
      reply = { id, error: errorMessage(error) };
    }
    self.postMessage(reply);
  }
);
