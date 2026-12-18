import type {
  SolverWorkerEvent,
  SolverWorkerMessage,
} from "../../types/construction";
import { solver } from "../scripts/world3/construction/construction-solver";
import { setSolverLogger } from "../scripts/world3/construction/solver-logger";

// Bun's worker global scope; bun-types does not declare it.
declare var self: Worker;

if (Bun.isMainThread) {
  throw new Error("construction-solver.worker must be spawned as a Worker");
}

const post = (event: SolverWorkerEvent): void => {
  self.postMessage(event);
};

setSolverLogger({
  log: (message) => post({ type: "log", level: "log", message }),
  info: (message) => post({ type: "log", level: "info", message }),
  warn: (message) => post({ type: "log", level: "warn", message }),
  error: (message) => post({ type: "log", level: "error", message }),
});

let cancelled = false;

self.onmessage = async ({ data: msg }: MessageEvent<SolverWorkerMessage>) => {
  if (msg.type === "cancel") {
    cancelled = true;
    return;
  }

  if (msg.type === "solve") {
    try {
      const result = await solver(msg.data, msg.weights, msg.solveTimeMs, {
        shouldCancel: () => cancelled,
        onProgress: (progress) => post({ type: "progress", progress }),
      });
      post({ type: "done", result });
    } catch (err) {
      const e = err as Error;
      post({ type: "error", message: e.message, stack: e.stack });
    }
  }
};
