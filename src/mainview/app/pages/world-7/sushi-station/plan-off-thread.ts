// Auto's next steps and the Doubler ranking (#383) for the Advisor, worked
// out off the page's thread (#205). The planner's beam search takes over a
// second on a full Board; run in the render it froze the window before the
// page painted. A worker does the job instead; where no worker can start, it
// runs after the page paints.
import type { DoublerInput, DoublerRanking } from "@/shared/sushi/doublers";
import type { NextSteps, NextStepsInput } from "@/shared/sushi/next-steps";
import {
  type PlanAnswer,
  type PlanAnswers,
  type PlanJob,
  runJob,
} from "./plan-jobs";
import type { PlanRequest } from "./plan-worker";

type PlanReply =
  | { readonly id: number; readonly answer: PlanAnswer }
  | { readonly id: number; readonly error: string };

export type Planner = {
  /** Auto's next steps for `input`, each request answered with its own plan. */
  readonly plan: (input: NextStepsInput) => Promise<NextSteps>;
  /** The Doubler ranking for `input` (ADR 0053). */
  readonly rankDoublers: (input: DoublerInput) => Promise<DoublerRanking>;
  readonly dispose: () => void;
};

type Pending = {
  readonly job: PlanJob;
  readonly resolve: (answer: PlanAnswer) => void;
  readonly reject: (error: Error) => void;
};

const startWorker = (): Worker | null => {
  try {
    return new Worker(new URL("./plan-worker.ts", import.meta.url), {
      type: "module",
    });
  } catch (error) {
    console.warn("No planner worker: planning on the page's thread:", error);
    return null;
  }
};

/** Runs the job in place, after a macrotask so the page paints first. */
const runLater = (job: PlanJob): Promise<PlanAnswer> =>
  new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(runJob(job));
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }, 0);
  });

export const createPlanner = (): Planner => {
  let worker = typeof Worker === "undefined" ? null : startWorker();
  const pending = new Map<number, Pending>();
  let nextId = 0;

  /** The worker failed: its requests, and every later one, plan in place. */
  const fallBack = () => {
    console.warn("The planner worker failed: planning on the page's thread");
    worker?.terminate();
    worker = null;
    const left = [...pending.values()];
    pending.clear();
    for (const p of left) {
      runLater(p.job).then(p.resolve, p.reject);
    }
  };

  if (worker) {
    worker.addEventListener("message", (event: MessageEvent<PlanReply>) => {
      const reply = event.data;
      const p = pending.get(reply.id);
      pending.delete(reply.id);
      if (!p) {
        return;
      }
      if ("answer" in reply) {
        p.resolve(reply.answer);
      } else {
        p.reject(new Error(reply.error));
      }
    });
    worker.addEventListener("error", fallBack);
  }

  const ask = (job: PlanJob): Promise<PlanAnswer> => {
    if (worker === null) {
      return runLater(job);
    }
    const id = nextId++;
    const request: PlanRequest = { id, job };
    return new Promise((resolve, reject) => {
      pending.set(id, { job, resolve, reject });
      try {
        worker?.postMessage(request);
      } catch {
        // The input does not clone: run it here.
        pending.delete(id);
        runLater(job).then(resolve, reject);
      }
    });
  };

  return {
    // A job's answer is of its own kind (`runJob`).
    plan: (input) =>
      ask({ kind: "next-steps", input }) as Promise<PlanAnswers["next-steps"]>,
    rankDoublers: (input) =>
      ask({ kind: "doublers", input }) as Promise<PlanAnswers["doublers"]>,
    dispose: () => {
      worker?.terminate();
      worker = null;
      pending.clear();
    },
  };
};

let shared: Planner | null = null;

/** The page's one planner, started on first use. */
export const pagePlanner = (): Planner => (shared ??= createPlanner());
