// The Minehead page's plan, in a worker of its own (ADR 0014), so that no Save
// waits behind it to be read. It has no fallback: it can take a minute, and on
// the page's thread it would freeze the page and its Stop button.
import { createOffThread } from "@/lib/off-thread";
import type {
  MineheadAnswer,
  MineheadRequest,
} from "@/shared/minehead/planning";

export type MineheadPlanner = {
  /** Answered in the order asked. Rejects with a `WorkerUnavailableError`
   *  without a worker. */
  readonly ask: <Request extends MineheadRequest>(
    request: Request
  ) => Promise<MineheadAnswer<Request>>;
  readonly dispose: () => void;
};

export const createMineheadPlanner = (): MineheadPlanner => {
  const { ask, dispose } = createOffThread<MineheadRequest, unknown>({
    startWorker: () =>
      new Worker(new URL("./plan-worker.ts", import.meta.url), {
        type: "module",
      }),
    runInPlace: null,
  });
  return {
    ask: <Request extends MineheadRequest>(request: Request) =>
      ask(request) as Promise<MineheadAnswer<Request>>,
    dispose,
  };
};
