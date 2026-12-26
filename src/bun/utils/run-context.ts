import { AsyncLocalStorage } from "node:async_hooks";

export type RunContextStore = {
  runId: string;
  scriptId: string;
  scriptName: string;
  startedAt: number;
  /** The folder of the Queue item's Kept Frames; made when it is not there. */
  keptFrameDir?: () => string;
};

export const runContext = new AsyncLocalStorage<RunContextStore>();
