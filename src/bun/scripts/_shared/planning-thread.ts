// A Script's planning, off the Bun main thread (#258, ADR 0014), common to
// every Script that plans (#409) and to the reader of the Local save (#488).
// A plan takes hundreds of ms: on the main thread, Stop and RPC replies waited
// behind it. One worker is kept warm for the Run; a request carries the Run's
// cancel, which ends the wait at once and stops the worker (a later request
// starts a new one). A worker that cannot start leaves the work on the thread,
// said once, or refuses it when the caller has no fallback. The page's own is
// `src/mainview/lib/off-thread.ts`: it cancels and restarts differently, so
// the two stay two.

import { AsyncResource } from "node:async_hooks";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import {
  type CancellationToken,
  OperationCancelledError,
} from "../../utils/cancellation-token";

/** What the worker is sent; it replies with the same id. */
export type PlanningMessage<Request> = {
  readonly id: number;
  readonly request: Request;
};

export type PlanningReply<Answer> =
  | { readonly id: number; readonly answer: Answer }
  | { readonly id: number; readonly error: string };

export type PlanningThread<Request, Answer> = {
  /** The request's answer; rejects with the cancellation when `token` is cancelled first. */
  readonly answer: (
    request: Request,
    token: CancellationToken
  ) => Promise<Answer>;
  /** Stops the worker; the Run is over. */
  readonly dispose: () => void;
};

/** Plans on the calling thread. */
export const planningInPlace = <Request, Answer>(
  answerInPlace: (request: Request) => Answer
): PlanningThread<Request, Answer> => ({
  answer: (request, token) => {
    try {
      token.throwIfCancelled();
      return Promise.resolve(answerInPlace(request));
    } catch (error) {
      return Promise.reject(error);
    }
  },
  dispose: () => {},
});

type Pending<Request, Answer> = {
  readonly request: Request;
  readonly token: CancellationToken;
  readonly resolve: (answer: Answer) => void;
  readonly reject: (error: Error) => void;
};

/** For the log: a file that is not found is named with its whole path, which
 *  is left out. */
const withoutPath = (text: string): string =>
  text.replace(/(?:file:\/+)?[a-z]:[\\/][^"'()\n]*/gi, "a file");

const messageOf = (error: unknown): string =>
  withoutPath(error instanceof Error ? error.message : String(error));

export const createPlanningThread = <Request, Answer>(options: {
  readonly workerPath: string | URL;
  /**
   * What the calling thread runs when no worker can answer; null when there
   * is no fallback, and a request is then refused with a
   * `WorkerUnavailableError`.
   */
  readonly answerInPlace: ((request: Request) => Answer) | null;
  readonly log: (level: "warn", msg: string) => void;
  /** What the log lines call the worker. */
  readonly workerName?: string;
}): PlanningThread<Request, Answer> => {
  const { workerPath, answerInPlace, log, workerName = "planning" } = options;
  const { answer: inPlace } = planningInPlace<Request, Answer>(
    answerInPlace ??
      (() => {
        throw new WorkerUnavailableError("nothing runs in its place");
      })
  );
  const pending = new Map<number, Pending<Request, Answer>>();
  let nextId = 0;
  let worker: Worker | null = null;
  /** The worker failed: every request is planned on the thread, or refused. */
  let onThread = false;
  let disposed = false;

  const answerHere = (p: Pending<Request, Answer>): void => {
    inPlace(p.request, p.token).then(p.resolve, p.reject);
  };

  const fallBack = (why: string): void => {
    if (!onThread) {
      log(
        "warn",
        answerInPlace === null
          ? `${workerName} worker ${why} — nothing answers in its place`
          : `${workerName} worker ${why} — its work runs on the Bun main thread, so Stop may be answered late`
      );
    }
    onThread = true;
    const w = worker;
    worker = null;
    w?.terminate();
    const left = [...pending.values()];
    pending.clear();
    for (const p of left) {
      answerHere(p);
    }
  };

  const post = (w: Worker, id: number, p: Pending<Request, Answer>): void => {
    try {
      w.postMessage({
        id,
        request: p.request,
      } satisfies PlanningMessage<Request>);
    } catch (error) {
      // The request does not clone: plan it here, or refuse it.
      pending.delete(id);
      log(
        "warn",
        `${workerName} request not sent to the worker (${messageOf(error)}) — ${
          answerInPlace === null
            ? "not answered"
            : "answered on the Bun main thread"
        }`
      );
      answerHere(p);
    }
  };

  // Bun does not carry AsyncLocalStorage context into Worker events, so the
  // handlers are bound to the Run's context: their log lines keep its ids.
  const start = (): Worker | null => {
    let w: Worker;
    try {
      w = new Worker(workerPath);
    } catch (error) {
      fallBack(`did not start (${messageOf(error)})`);
      return null;
    }
    w.addEventListener(
      "message",
      AsyncResource.bind(
        ({ data: reply }: MessageEvent<PlanningReply<Answer>>) => {
          const p = pending.get(reply.id);
          pending.delete(reply.id);
          if (p === undefined) {
            return; // cancelled meanwhile
          }
          if ("answer" in reply) {
            p.resolve(reply.answer);
          } else {
            p.reject(new Error(reply.error));
          }
        }
      )
    );
    w.addEventListener(
      "error",
      AsyncResource.bind((event: ErrorEvent) => {
        if (worker === w) {
          fallBack(`did not start (${withoutPath(event.message)})`);
        }
      })
    );
    w.addEventListener(
      "close",
      AsyncResource.bind(({ code }: CloseEvent) => {
        if (worker === w) {
          fallBack(`exited with code ${code}`);
        }
      })
    );
    return w;
  };

  /** The worker is busy with a plan nobody needs: a new one takes the rest. */
  const restart = (): void => {
    const w = worker;
    worker = null;
    w?.terminate();
    if (pending.size === 0 || disposed) {
      return;
    }
    worker = start();
    if (worker !== null) {
      for (const [id, p] of pending) {
        post(worker, id, p);
      }
    }
  };

  worker = start();

  return {
    answer: (request, token) => {
      if (token.isCancelled()) {
        return Promise.reject(new OperationCancelledError());
      }
      if (onThread || disposed) {
        return inPlace(request, token);
      }
      if (worker === null) {
        worker = start();
        if (worker === null) {
          return inPlace(request, token);
        }
      }
      const id = nextId++;
      return new Promise<Answer>((resolve, reject) => {
        const stopListening = token.onCancel(() => {
          if (pending.delete(id)) {
            reject(new OperationCancelledError());
            restart();
          }
        });
        const p: Pending<Request, Answer> = {
          request,
          token,
          resolve: (answer) => {
            stopListening();
            resolve(answer);
          },
          reject: (error) => {
            stopListening();
            reject(error);
          },
        };
        pending.set(id, p);
        post(worker!, id, p);
      });
    },
    dispose: () => {
      disposed = true;
      const w = worker;
      worker = null;
      w?.terminate();
      const left = [...pending.values()];
      pending.clear();
      for (const p of left) {
        p.reject(new Error("the worker was stopped"));
      }
    },
  };
};
