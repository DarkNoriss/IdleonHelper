// The Construction page's Cog board plan, in a worker of its own (ADR 0014),
// so that no Save waits behind it to be read. It has no fallback: it takes
// 5 to 10 seconds, and on the page's thread it would freeze the page and its
// Stop button.
import { createOffThread, type OffThread } from "@/lib/off-thread";
import type { BoardPlan, BoardPlanJob } from "./plan-job";

export type BoardPlanner = OffThread<BoardPlanJob, BoardPlan>;

export const createBoardPlanner = (): BoardPlanner =>
  createOffThread<BoardPlanJob, BoardPlan>({
    startWorker: () =>
      new Worker(new URL("./plan-worker.ts", import.meta.url), {
        type: "module",
      }),
    runInPlace: null,
  });
