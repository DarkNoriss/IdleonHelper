// The planning worker with no fallback (#409): what the calling thread must
// not run is refused. The worker's answers, a stop and the fallback are
// checked with the Sushi Station's requests, in its `planning-thread.test.ts`.

import { describe, expect, test } from "bun:test";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../utils/cancellation-token";
import { createPlanningThread } from "./planning-thread";

const NO_WORKER = new URL("./no-such.worker.ts", import.meta.url);

/** A thread with no fallback, and what it logs. */
const withoutFallback = (workerPath: string | URL) => {
  const lines: string[] = [];
  const thread = createPlanningThread<unknown, unknown>({
    workerPath,
    answerInPlace: null,
    log: (level, msg) => lines.push(`${level} ${msg}`),
  });
  return { thread, lines };
};

describe("a planning worker with no fallback", () => {
  test("that cannot start refuses every request and says so once", async () => {
    const { thread, lines } = withoutFallback(NO_WORKER);
    const token = createCancellationToken();
    try {
      await expect(thread.answer(1, token)).rejects.toBeInstanceOf(
        WorkerUnavailableError
      );
      await expect(thread.answer(2, token)).rejects.toBeInstanceOf(
        WorkerUnavailableError
      );
    } finally {
      thread.dispose();
    }
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(
      /^warn planning worker did not start \(.+\) — nothing answers in its place$/
    );
  });

  test("that cannot start still ends a stopped wait as a stop", async () => {
    const { thread } = withoutFallback(NO_WORKER);
    const token = createCancellationToken();
    try {
      const pending = thread.answer(1, token);
      token.cancel();
      await expect(pending).rejects.toBeInstanceOf(OperationCancelledError);
      await expect(thread.answer(2, token)).rejects.toBeInstanceOf(
        OperationCancelledError
      );
    } finally {
      thread.dispose();
    }
  });

  test("refuses a request that cannot be sent and answers the next", async () => {
    const echo = URL.createObjectURL(
      new Blob(
        [
          "self.onmessage = ({ data: { id, request } }) => self.postMessage({ id, answer: request });",
        ],
        { type: "application/javascript" }
      )
    );
    const { thread, lines } = withoutFallback(echo);
    const token = createCancellationToken();
    try {
      await expect(thread.answer(() => {}, token)).rejects.toBeInstanceOf(
        WorkerUnavailableError
      );
      expect(await thread.answer("next", token)).toBe("next");
    } finally {
      thread.dispose();
      URL.revokeObjectURL(echo);
    }
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/not sent to the worker \(.+\) — not answered$/);
  });
});
