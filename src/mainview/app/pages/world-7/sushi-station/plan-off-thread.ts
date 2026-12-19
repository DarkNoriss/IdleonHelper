// Auto's next steps for the Advisor, planned off the page's thread (#205).
// The planner's beam search takes over a second on a full Board; run in the
// render it froze the window before the page painted. A worker plans
// instead; where no worker can start, the plan runs after the page paints.
import {
  type NextSteps,
  type NextStepsInput,
  nextSteps,
} from "@/shared/sushi/next-steps";
import type { PlanRequest } from "./plan-worker";

type PlanReply =
  | { readonly id: number; readonly plan: NextSteps }
  | { readonly id: number; readonly error: string };

export type Planner = {
  /** Auto's next steps for `input`, each request answered with its own plan. */
  readonly plan: (input: NextStepsInput) => Promise<NextSteps>;
  readonly dispose: () => void;
};

type Pending = {
  readonly input: NextStepsInput;
  readonly resolve: (plan: NextSteps) => void;
  readonly reject: (error: Error) => void;
};

const startWorker = (): Worker | null => {
  try {
    return new Worker(new URL("./plan-worker.ts", import.meta.url), {
      type: "module",
    });
  } catch {
    return null;
  }
};

/** Plans in place, after a macrotask so the page paints first. */
const planLater = (input: NextStepsInput): Promise<NextSteps> =>
  new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(nextSteps(input));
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
    worker?.terminate();
    worker = null;
    const left = [...pending.values()];
    pending.clear();
    for (const p of left) {
      planLater(p.input).then(p.resolve, p.reject);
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
      if ("plan" in reply) {
        p.resolve(reply.plan);
      } else {
        p.reject(new Error(reply.error));
      }
    });
    worker.addEventListener("error", fallBack);
  }

  return {
    plan: (input) => {
      if (worker === null) {
        return planLater(input);
      }
      const id = nextId++;
      const request: PlanRequest = { id, input };
      return new Promise((resolve, reject) => {
        pending.set(id, { input, resolve, reject });
        try {
          worker?.postMessage(request);
        } catch {
          // The input does not clone: plan it here.
          pending.delete(id);
          planLater(input).then(resolve, reject);
        }
      });
    },
    dispose: () => {
      worker?.terminate();
      worker = null;
      pending.clear();
    },
  };
};
