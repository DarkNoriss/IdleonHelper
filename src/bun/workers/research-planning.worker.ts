// The Research Script's planning thread (ADR 0014, #411, #415): the Lens
// layout or that of the Grid shapes, the drags to it and what the screen should
// say after each, asked by
// `planning-thread.ts` so the Bun main thread stays free to hear Stop.
import { errorMessage } from "@/shared/error-message";
import { type LensJobRequest, planLensJob } from "@/shared/research/lens-job";
import {
  planShapeJob,
  type ShapeJobRequest,
} from "@/shared/research/shape-job";
import type {
  PlanningMessage,
  PlanningReply,
} from "../scripts/_shared/planning-thread";

// Bun's worker global scope; bun-types does not declare it.
declare var self: Worker;

if (Bun.isMainThread) {
  throw new Error("research-planning.worker must be spawned as a Worker");
}

self.addEventListener(
  "message",
  ({
    data: { id, request },
  }: MessageEvent<PlanningMessage<LensJobRequest | ShapeJobRequest>>) => {
    let reply: PlanningReply<unknown>;
    try {
      reply = {
        id,
        answer: "job" in request ? planShapeJob(request) : planLensJob(request),
      };
    } catch (error) {
      reply = {
        id,
        error: errorMessage(error),
      };
    }
    self.postMessage(reply);
  }
);
