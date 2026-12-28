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
  /**
   * The job's own answer, however many are in flight. A job with a `signal` can
   * be taken back: its promise rejects, it is not started when it has not been,
   * and one that runs is ended, so that the next can start.
   */
  readonly ask: (job: Job, signal?: AbortSignal) => Promise<Answer>;
  readonly dispose: () => void;
};

type Pending<Job, Answer> = {
  readonly job: Job;
  readonly signal: AbortSignal | undefined;
  /** Whether the worker has it. */
  isSent: boolean;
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
  const runLater = (job: Job, signal?: AbortSignal): Promise<Answer> =>
    runInPlace === null
      ? Promise.reject(new WorkerUnavailableError("the job has no fallback"))
      : new Promise((resolve, reject) => {
          setTimeout(() => {
            try {
              signal?.throwIfAborted();
              resolve(runInPlace(job));
            } catch (error) {
              reject(error instanceof Error ? error : new Error(String(error)));
            }
          }, 0);
        });

  /** By id, in the order asked. */
  const pending = new Map<number, Pending<Job, Answer>>();
  let nextId = 0;

  /** The worker failed: its jobs, and every later one, run in place or are refused. */
  const fallBack = () => {
    console.warn(`The planner worker failed: ${instead}`);
    worker?.terminate();
    worker = null;
    leaveToThePage();
  };
  const leaveToThePage = () => {
    const left = [...pending.values()];
    pending.clear();
    for (const p of left) {
      runLater(p.job, p.signal).then(p.resolve, p.reject);
    }
  };

  const send = (id: number, p: Pending<Job, Answer>) => {
    const request: OffThreadRequest<Job> = { id, job: p.job };
    p.isSent = true;
    try {
      worker?.postMessage(request);
    } catch {
      // The input does not clone: run it here, or refuse it.
      pending.delete(id);
      runLater(p.job, p.signal).then(p.resolve, p.reject);
    }
  };

  /**
   * Sends what may go to the worker now. What it was sent cannot be taken out
   * of its queue again, so a job that may be taken back waits here for those
   * before it.
   */
  const sendNext = () => {
    let isFirst = true;
    for (const [id, p] of pending) {
      if (!p.isSent && (isFirst || p.signal === undefined)) {
        send(id, p);
      }
      isFirst &&= !pending.has(id);
    }
  };

  const listenTo = (started: Worker) => {
    started.addEventListener(
      "message",
      (event: MessageEvent<OffThreadReply<Answer>>) => {
        const reply = event.data;
        const p = pending.get(reply.id);
        if (started !== worker || !p) {
          return;
        }
        pending.delete(reply.id);
        sendNext();
        if ("answer" in reply) {
          p.resolve(reply.answer);
        } else {
          p.reject(new Error(reply.error));
        }
      }
    );
    started.addEventListener("error", () => {
      if (started === worker) {
        fallBack();
      }
    });
  };
  const startAnew = () => {
    worker = typeof Worker === "undefined" ? null : start();
    if (worker !== null) {
      listenTo(worker);
    }
  };

  let worker: Worker | null = null;
  startAnew();

  /** Only the end of the worker ends a job it has: the other jobs go to a new
   *  one. */
  const takeBack = (id: number) => {
    const p = pending.get(id);
    if (!p) {
      return;
    }
    pending.delete(id);
    p.reject(p.signal?.reason);
    if (!p.isSent) {
      return;
    }
    worker?.terminate();
    startAnew();
    if (worker === null) {
      leaveToThePage();
      return;
    }
    for (const other of pending.values()) {
      other.isSent = false;
    }
    sendNext();
  };

  return {
    ask: (job, signal) => {
      if (signal?.aborted) {
        return Promise.reject(signal.reason);
      }
      if (worker === null) {
        return runLater(job, signal);
      }
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { job, signal, resolve, reject, isSent: false });
        signal?.addEventListener("abort", () => takeBack(id), { once: true });
        sendNext();
      });
    },
    dispose: () => {
      worker?.terminate();
      worker = null;
      pending.clear();
    },
  };
};
