// Heavy work off the page's thread (#205, ADR 0014), common to every page
// that plans (#409). Run in the render, a plan froze the window before the
// page painted. A worker does the job instead; where no worker can start, it
// runs after the page paints, or is refused when the caller has no fallback.
// The Scripts' own is `src/bun/scripts/_shared/planning-thread.ts`: it
// cancels and restarts differently, so the two stay two.
import { WorkerUnavailableError } from "@/shared/worker-unavailable";

/** What the worker is sent; it replies with the same id. */
export type OffThreadRequest<Job> = {
  readonly id: number;
  readonly job: Job;
};

type OffThreadReply<Answer> =
  | { readonly id: number; readonly answer: Answer }
  | { readonly id: number; readonly error: string };

export type OffThread<Job, Answer> = {
  /** The job's own answer, however many are in flight. */
  readonly ask: (job: Job) => Promise<Answer>;
  readonly dispose: () => void;
};

type Pending<Job, Answer> = {
  readonly job: Job;
  readonly resolve: (answer: Answer) => void;
  readonly reject: (error: Error) => void;
};

export const createOffThread = <Job, Answer>(options: {
  /**
   * Starts the worker. The caller writes `new Worker(new URL(...))` itself:
   * the bundler finds a worker only where its path is written out.
   */
  readonly startWorker: () => Worker;
  /**
   * What the page's thread runs when no worker can answer; null when there is
   * no fallback, and a job is then refused with a `WorkerUnavailableError`.
   */
  readonly runInPlace: ((job: Job) => Answer) | null;
}): OffThread<Job, Answer> => {
  const { startWorker, runInPlace } = options;
  const instead =
    runInPlace === null
      ? "nothing runs in its place"
      : "planning on the page's thread";

  const start = (): Worker | null => {
    try {
      return startWorker();
    } catch (error) {
      console.warn(`No planner worker: ${instead}:`, error);
      return null;
    }
  };

  /** Runs the job in place, after a macrotask so the page paints first. */
  const runLater = (job: Job): Promise<Answer> =>
    runInPlace === null
      ? Promise.reject(new WorkerUnavailableError("the job has no fallback"))
      : new Promise((resolve, reject) => {
          setTimeout(() => {
            try {
              resolve(runInPlace(job));
            } catch (error) {
              reject(error instanceof Error ? error : new Error(String(error)));
            }
          }, 0);
        });

  let worker = typeof Worker === "undefined" ? null : start();
  const pending = new Map<number, Pending<Job, Answer>>();
  let nextId = 0;

  /** The worker failed: its jobs, and every later one, run in place or are refused. */
  const fallBack = () => {
    console.warn(`The planner worker failed: ${instead}`);
    worker?.terminate();
    worker = null;
    const left = [...pending.values()];
    pending.clear();
    for (const p of left) {
      runLater(p.job).then(p.resolve, p.reject);
    }
  };

  if (worker) {
    worker.addEventListener(
      "message",
      (event: MessageEvent<OffThreadReply<Answer>>) => {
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
      }
    );
    worker.addEventListener("error", fallBack);
  }

  return {
    ask: (job) => {
      if (worker === null) {
        return runLater(job);
      }
      const id = nextId++;
      const request: OffThreadRequest<Job> = { id, job };
      return new Promise((resolve, reject) => {
        pending.set(id, { job, resolve, reject });
        try {
          worker?.postMessage(request);
        } catch {
          // The input does not clone: run it here, or refuse it.
          pending.delete(id);
          runLater(job).then(resolve, reject);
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
