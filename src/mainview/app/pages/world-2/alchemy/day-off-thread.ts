// The day's plan, worked out off the page's thread (ADR 0014).
import { createOffThread, type OffThread } from "@/lib/off-thread";
import { type DayGlance, type DayJob, readDay } from "./day-glance";

export type DayReader = OffThread<DayJob, DayGlance>;

export const createDayReader = (): DayReader =>
  createOffThread<DayJob, DayGlance>({
    startWorker: () =>
      new Worker(new URL("./day-worker.ts", import.meta.url), {
        type: "module",
      }),
    runInPlace: readDay,
  });

let shared: DayReader | null = null;

/** The page's one reader, started on first use. */
export const pageDayReader = (): DayReader => (shared ??= createDayReader());
