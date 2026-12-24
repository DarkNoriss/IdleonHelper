// The Research Script's planning thread (ADR 0014, #411, #415, #420): Research
// Auto's plan and forecast, and for a layout of the Lenses or the Grid shapes
// the drags to it and what the screen should say after each, asked by
// `planning-thread.ts` so the Bun main thread stays free to hear Stop.
import { errorMessage } from "@/shared/error-message";
import { forecastResearch } from "@/shared/research/forecast";
import { planLensJob } from "@/shared/research/lens-job";
import { planJob } from "@/shared/research/plan";
import { planShapeJob } from "@/shared/research/shape-job";
import type {
  PlanningMessage,
  PlanningReply,
} from "../scripts/_shared/planning-thread";
import type { ResearchRequest } from "../scripts/world7/research/planning-thread";

// Bun's worker global scope; bun-types does not declare it.
declare var self: Worker;

if (Bun.isMainThread) {
  throw new Error("research-planning.worker must be spawned as a Worker");
}

const answerOf = (request: ResearchRequest): unknown => {
  if (!("job" in request)) {
    return planLensJob(request);
  }
  switch (request.job) {
    case "shapes":
      return planShapeJob(request);
    case "plan":
      return planJob(request.input);
    case "forecast":
      return forecastResearch(request.input);
  }
};

self.addEventListener(
  "message",
  ({
    data: { id, request },
  }: MessageEvent<PlanningMessage<ResearchRequest>>) => {
    let reply: PlanningReply<unknown>;
    try {
      reply = {
        id,
        answer: answerOf(request),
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
