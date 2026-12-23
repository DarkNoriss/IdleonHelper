// The Research page's forecast thread: see `forecast-off-thread.ts`.
import type { OffThreadRequest } from "@/lib/off-thread";
import {
  type ForecastInput,
  forecastResearch,
} from "@/shared/research/forecast";

declare const self: Worker;

self.addEventListener(
  "message",
  (event: MessageEvent<OffThreadRequest<ForecastInput>>) => {
    const { id, job } = event.data;
    try {
      self.postMessage({ id, answer: forecastResearch(job) });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  }
);
