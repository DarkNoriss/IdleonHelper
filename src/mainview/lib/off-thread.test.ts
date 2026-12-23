// What a page's worker does when it cannot start (#409, ADR 0014): the job
// runs in place after the page paints, or is refused when there is no
// fallback. A worker that answers is checked with the Sushi Station's jobs,
// in its `plan-off-thread.test.ts`.
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import { createOffThread } from "./off-thread";

/** The two ways a worker does not start: at once, and with an error event. */
const noStart: [string, () => Worker][] = [
  [
    "throws",
    () => {
      throw new Error("no workers here");
    },
  ],
  [
    "fails after it was made",
    () => new Worker(new URL("./no-such-worker.ts", import.meta.url)),
  ],
];

let warn: ReturnType<typeof spyOn>;
beforeEach(() => {
  warn = spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  warn.mockRestore();
});

describe.each(noStart)("a worker whose start %s", (_, startWorker) => {
  test("leaves the job to the page's thread, not before the page paints", async () => {
    const ran: number[] = [];
    const thread = createOffThread<number, number>({
      startWorker,
      runInPlace: (job) => {
        ran.push(job);
        return job * 2;
      },
    });
    const answer = thread.ask(4);
    await Promise.resolve();
    expect(ran).toEqual([]);
    expect(await answer).toBe(8);
    expect(await thread.ask(5)).toBe(10);
    expect(warn).toHaveBeenCalledTimes(1);
    thread.dispose();
  });

  test("refuses the job when there is no fallback", async () => {
    const thread = createOffThread<number, number>({
      startWorker,
      runInPlace: null,
    });
    await expect(thread.ask(4)).rejects.toBeInstanceOf(WorkerUnavailableError);
    await expect(thread.ask(5)).rejects.toBeInstanceOf(WorkerUnavailableError);
    expect(warn).toHaveBeenCalledTimes(1);
    thread.dispose();
  });
});
