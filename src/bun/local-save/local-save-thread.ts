// The Local save, read off the Bun main thread (#459, ADR 0014). There is no
// fallback on the calling thread: a worker that does not start leaves the
// Local save unreadable, so there is no proof and no Game restart.
// How the worker is started, asked, cancelled and replaced is
// `scripts/_shared/planning-thread.ts`.

import { createPlanningThread } from "../scripts/_shared/planning-thread";
import {
  type CancellationToken,
  OperationCancelledError,
} from "../utils/cancellation-token";
import type { LocalSaveReading } from "./local-save";

/** The bundled worker's file name under the app's workers folder (scripts/build-worker.ts). */
export const LOCAL_SAVE_WORKER_FILE = "local-save.worker.js";

export type LocalSaveRequest = { readonly dir: string };

export type LocalSaveThread = {
  /**
   * What the Local save says now, or why it cannot be read; the files are read
   * only when they changed since the last call. Rejects only with the
   * cancellation, when `token` is cancelled first.
   */
  readonly read: (token: CancellationToken) => Promise<LocalSaveReading>;
  /** Stops the worker. A read under way answers that there is none. */
  readonly dispose: () => void;
};

export const createLocalSaveThread = (options: {
  readonly workerPath: string | URL;
  /** The folder to read: `localSaveDir()` in the app. */
  readonly dir: string;
  readonly log: (level: "warn", msg: string) => void;
}): LocalSaveThread => {
  const { workerPath, dir, log } = options;
  const thread = createPlanningThread<LocalSaveRequest, LocalSaveReading>({
    workerPath,
    answerInPlace: null,
    log,
    workerName: "Local save",
  });
  return {
    read: async (token) => {
      try {
        return await thread.answer({ dir }, token);
      } catch (error) {
        if (error instanceof OperationCancelledError) {
          throw error;
        }
        return {
          ok: false,
          problem: "no-worker",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    },
    dispose: thread.dispose,
  };
};
