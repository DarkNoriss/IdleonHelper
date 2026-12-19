// The Sushi Station's planning, off the Bun main thread (#258, ADR 0014).
// A full Board's plan, Record hold forecast or next steps takes hundreds of
// ms, and Auto plans after every Merge: on the main thread, Stop and RPC
// replies waited behind it. One worker is kept warm for the Run; a request
// carries the Run's cancel, which ends the wait at once and stops the
// worker (a later request starts a new one). A worker that cannot start
// leaves the planning on the thread, said once. The pattern is
// `construction-solver-orchestrator.ts`.

import { AsyncResource } from "node:async_hooks";
import {
  answerPlanning,
  type PlanningAnswer,
  type PlanningRequest,
} from "@/shared/sushi/planning";
import {
  type CancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import type {
  PlanningMessage,
  PlanningReply,
} from "../../../workers/sushi-planning.worker";
import type { ModeLog } from "./sushi-modes";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const PLANNING_WORKER_FILE = "sushi-planning.worker.js";

export type SushiPlanning = {
  /** The request's answer; rejects with the cancellation when `token` is cancelled first. */
  readonly answer: <R extends PlanningRequest>(
    request: R,
    token: CancellationToken
  ) => Promise<PlanningAnswer<R>>;
  /** Stops the worker; the Run is over. */
  readonly dispose: () => void;
};

const inPlace = <R extends PlanningRequest>(
  request: R,
  token: CancellationToken
): Promise<PlanningAnswer<R>> => {
  try {
    token.throwIfCancelled();
    return Promise.resolve(answerPlanning(request));
  } catch (error) {
    return Promise.reject(error);
  }
};

/** Plans on the calling thread: the tests' default, and the fallback. */
export const inPlacePlanning: SushiPlanning = {
  answer: inPlace,
  dispose: () => {},
};

type Pending = {
  readonly request: PlanningRequest;
  readonly token: CancellationToken;
  readonly resolve: (answer: unknown) => void;
  readonly reject: (error: Error) => void;
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const createSushiPlanning = (options: {
  readonly workerPath: string | URL;
  readonly log: ModeLog;
}): SushiPlanning => {
  const { workerPath, log } = options;
  const pending = new Map<number, Pending>();
  let nextId = 0;
  let worker: Worker | null = null;
  /** The worker failed: every request is planned on the thread. */
  let onThread = false;
  let disposed = false;

  const answerHere = (p: Pending): void => {
    inPlace(p.request, p.token).then(p.resolve, p.reject);
  };

  const fallBack = (why: string): void => {
    if (!onThread) {
      log(
        "warn",
        `planning worker ${why} — planning runs on the Bun main thread, so Stop may be answered late`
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

  const post = (w: Worker, id: number, p: Pending): void => {
    try {
      w.postMessage({ id, request: p.request } satisfies PlanningMessage);
    } catch (error) {
      // The request does not clone: plan it here.
      pending.delete(id);
      log(
        "warn",
        `planning request not sent to the worker (${messageOf(error)}) — planned on the Bun main thread`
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
      AsyncResource.bind(({ data: reply }: MessageEvent<PlanningReply>) => {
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
      })
    );
    w.addEventListener(
      "error",
      AsyncResource.bind((event: ErrorEvent) => {
        if (worker === w) {
          fallBack(`did not start (${event.message})`);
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
    answer: <R extends PlanningRequest>(
      request: R,
      token: CancellationToken
    ): Promise<PlanningAnswer<R>> => {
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
      return new Promise<PlanningAnswer<R>>((resolve, reject) => {
        const stopListening = token.onCancel(() => {
          if (pending.delete(id)) {
            reject(new OperationCancelledError());
            restart();
          }
        });
        const p: Pending = {
          request,
          token,
          resolve: (answer) => {
            stopListening();
            resolve(answer as PlanningAnswer<R>);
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
        p.reject(new Error("the planning was disposed"));
      }
    },
  };
};
