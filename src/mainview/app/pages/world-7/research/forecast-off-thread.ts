// The Research page's 30-day forecast, in a worker of its own (ADR 0014), so
// that no plan waits behind it. It has no fallback: it can take seconds, and
// on the page's thread it would freeze the page and its Stop button.
import { createOffThread, type OffThread } from "@/lib/off-thread";
import type {
  ForecastInput,
  ResearchForecast,
} from "@/shared/research/forecast";

export type Forecaster = OffThread<ForecastInput, ResearchForecast>;

export const createForecaster = (): Forecaster =>
  createOffThread<ForecastInput, ResearchForecast>({
    startWorker: () =>
      new Worker(new URL("./forecast-worker.ts", import.meta.url), {
        type: "module",
      }),
    runInPlace: null,
  });
