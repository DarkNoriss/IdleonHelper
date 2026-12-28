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

describe("a job that is taken back", () => {
  /** Workers that answer only when told to. */
  const fakes = () => {
    const made: {
      got: number[];
      ended: boolean;
      answer: () => void;
      fail: () => void;
    }[] = [];
    const startWorker = (): Worker => {
      const listeners = new Map<string, (event: unknown) => void>();
      const sent: { id: number; job: number }[] = [];
      const one = {
        got: [] as number[],
        ended: false,
        answer: () => {
          const { id, job } = sent.shift()!;
          listeners.get("message")!({ data: { id, answer: job * 2 } });
        },
        fail: () => listeners.get("error")!({}),
      };
      made.push(one);
      return {
        addEventListener: (type: string, on: (event: unknown) => void) =>
          listeners.set(type, on),
        postMessage: (request: { id: number; job: number }) => {
          sent.push(request);
          one.got.push(request.job);
        },
        terminate: () => {
          one.ended = true;
        },
      } as unknown as Worker;
    };
    const thread = createOffThread<number, number>({
      startWorker,
      runInPlace: null,
    });
    return { made, thread };
  };
  const taken = () => {
    const controller = new AbortController();
    return { signal: controller.signal, takeBack: () => controller.abort() };
  };

  test("before it has started is never started, and leaves the one that runs alone", async () => {
    const { made, thread } = fakes();
    const [first, second, third] = [taken(), taken(), taken()];
    const running = thread.ask(1, first.signal);
    const superseded = thread.ask(2, second.signal);
    const newest = thread.ask(3, third.signal);
    second.takeBack();
    await expect(superseded).rejects.toMatchObject({ name: "AbortError" });
    made[0]!.answer();
    expect(await running).toBe(2);
    made[0]!.answer();
    expect(await newest).toBe(6);
    expect(made.map(({ got }) => got)).toEqual([[1, 3]]);
  });

  test("while it runs does not hold up the next", async () => {
    const { made, thread } = fakes();
    const [first, second] = [taken(), taken()];
    const superseded = thread.ask(1, first.signal);
    const newest = thread.ask(2, second.signal);
    const other = thread.ask(3);
    first.takeBack();
    await expect(superseded).rejects.toMatchObject({ name: "AbortError" });
    expect(made.map(({ ended }) => ended)).toEqual([true, false]);
    // A job that nobody took back is asked again, not lost.
    expect(made[1]!.got.sort()).toEqual([2, 3]);
    made[1]!.answer();
    made[1]!.answer();
    expect(await Promise.all([newest, other])).toEqual([4, 6]);
  });

  test("after its answer changes nothing", async () => {
    const { made, thread } = fakes();
    const one = taken();
    const answer = thread.ask(1, one.signal);
    made[0]!.answer();
    expect(await answer).toBe(2);
    one.takeBack();
    expect(made).toHaveLength(1);
    expect(made[0]!.ended).toBe(false);
  });

  test("a new worker that fails is handled like the first", async () => {
    const { made, thread } = fakes();
    const one = taken();
    const superseded = thread.ask(1, one.signal);
    const newest = thread.ask(2, taken().signal);
    one.takeBack();
    await expect(superseded).rejects.toMatchObject({ name: "AbortError" });
    made[1]!.fail();
    await expect(newest).rejects.toBeInstanceOf(WorkerUnavailableError);
  });

  test("without a worker is not run in place either", async () => {
    const ran: number[] = [];
    const thread = createOffThread<number, number>({
      startWorker: () => {
        throw new Error("no workers here");
      },
      runInPlace: (job) => ran.push(job),
    });
    const one = taken();
    const superseded = thread.ask(1, one.signal);
    one.takeBack();
    await expect(superseded).rejects.toMatchObject({ name: "AbortError" });
    await thread.ask(2);
    expect(ran).toEqual([2]);
  });

  test("jobs with no signal all go to the worker at once, as before", () => {
    const { made, thread } = fakes();
    void thread.ask(1);
    void thread.ask(2);
    expect(made[0]!.got).toEqual([1, 2]);
  });
});
