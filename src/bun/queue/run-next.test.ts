// The Queue asked to run an item next, and telling the asker how that Run
// ended (#671, ADR 0090).

import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { ScriptMap } from "../../types/scripts";
import type { Game } from "../game/game";
import { type GameAdapter, openGameRun } from "../game/game-run";
import {
  defineScript,
  type ScriptContext,
  type ScriptDescriptor,
} from "../scripts/define-script";
import { delay } from "../utils/cancellation-token";
import { createQueueEngine, type QueueEngine } from "./engine";
import type { RunEnd } from "./run-asks";

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

const HOUR = 3_600_000;
const silent: GameAdapter = { create: () => ({}) as Game, cancel: () => {} };

const engines: QueueEngine[] = [];
beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  for (const engine of engines.splice(0)) {
    engine.stopAll();
  }
  jest.useRealTimers();
});

/** What one Run was given. */
type Seen = [id: string, args: unknown[], jobs: readonly string[] | undefined];

/**
 * A Queue on a fake Game that lists each Run. The Scripts:
 * - `auto` works for 10 ms and comes back in an hour; it starts over.
 * - `once` works for 10 ms and is done; it does not start over.
 * - `bad` throws.
 */
const queueOf = () => {
  const runs: Seen[] = [];
  let blocked = false;
  const noted =
    (id: string, run: (ctx: ScriptContext<unknown[]>) => Promise<unknown>) =>
    (ctx: ScriptContext<unknown[]>) => {
      runs.push([id, ctx.args, ctx.jobs]);
      return run(ctx);
    };
  const script = (
    id: string,
    run: (ctx: ScriptContext<unknown[]>) => Promise<unknown>,
    startsOver = false
  ): ScriptDescriptor =>
    defineScript<unknown[], unknown>({
      id,
      name: id,
      startsOver: () => startsOver,
      run: noted(id, run),
    });
  const engine = createQueueEngine({
    openRun: (run, options) => openGameRun(silent, run, options),
    openProbeRun: () => {
      throw new Error("no Probes in this test");
    },
    emit: () => {},
    addNotice: () => {},
    isBlocked: () => blocked,
    transcript: { begin: () => {}, end: () => {} },
  });
  engine.registerScripts([
    script(
      "auto",
      async ({ token }) => {
        await delay(10, token);
        return { nextRunAt: Date.now() + HOUR, did: "work" };
      },
      true
    ),
    script("once", ({ token }) => delay(10, token)),
    script("bad", async () => {
      throw new Error("the panel is not open");
    }),
  ]);
  engines.push(engine);
  const enqueue = (id: string, args: unknown[] = []) =>
    engine.enqueue(id as keyof ScriptMap, args).itemId;
  const ends: RunEnd[] = [];
  return {
    engine,
    runs,
    ran: () => runs.map(([id]) => id),
    enqueue,
    /** An `auto` that has run once and waits for its next time. */
    waitingAuto: async (args: unknown[] = []) => {
      const itemId = enqueue("auto", args);
      await advance(20);
      runs.splice(0);
      return itemId;
    },
    block: (is: boolean) => {
      blocked = is;
    },
    ends,
    runNext: (itemId: string, jobs?: readonly string[]) =>
      engine.runNext(itemId, { jobs, onEnded: (end) => ends.push(end) }),
    freeze: async (isLast = false) => {
      const ended = engine.cutOff({ frozeAt: Date.now(), isLast });
      await advance(200);
      await ended;
    },
  };
};

const COMPLETED: RunEnd = {
  how: "completed",
  result: { nextRunAt: expect.any(Number), did: "work" },
};

describe("an item asked to run next", () => {
  test("runs before the others due, after the Run in progress, which is not cut off", async () => {
    const q = queueOf();
    const auto = await q.waitingAuto();
    q.enqueue("once");
    await advance(5);
    q.enqueue("once");
    expect(q.runNext(auto)).toBe(true);
    await advance(100);

    expect(q.ran()).toEqual(["once", "auto", "once"]);
    expect(q.ends).toEqual([COMPLETED]);
  });

  test("runs before an item that stood ahead and comes due during the Run in progress", async () => {
    const q = queueOf();
    await q.waitingAuto(["ahead"]);
    const asked = await q.waitingAuto(["asked"]);
    await advance(HOUR - 35);
    q.enqueue("once");
    await advance(1);
    q.runNext(asked);
    await advance(100);
    expect(q.runs.map(([id, args]) => args[0] ?? id)).toEqual([
      "once",
      "asked",
      "ahead",
    ]);
  });

  test("that is not in the Queue is refused, and nobody is told anything", async () => {
    const q = queueOf();
    expect(q.runNext("gone")).toBe(false);
    await advance(20);
    expect(q.ends).toEqual([]);
  });

  test("a paused Queue starts nothing and keeps the place", async () => {
    const q = queueOf();
    const auto = await q.waitingAuto();
    q.engine.pause();
    q.enqueue("once");
    q.runNext(auto);
    q.enqueue("once");
    await advance(HOUR);
    expect(q.runs).toEqual([]);
    expect(q.ends).toEqual([]);

    q.engine.resume();
    await advance(100);
    expect(q.ran()).toEqual(["auto", "once", "once"]);
    expect(q.ends).toEqual([COMPLETED]);
  });

  test("a Blocked Queue starts nothing and keeps the place", async () => {
    const q = queueOf();
    const auto = await q.waitingAuto();
    q.block(true);
    q.enqueue("once");
    q.runNext(auto);
    await advance(HOUR);
    expect(q.runs).toEqual([]);

    q.block(false);
    q.engine.goOn();
    await advance(100);
    expect(q.ran()).toEqual(["auto", "once"]);
    expect(q.ends).toEqual([COMPLETED]);
  });

  test("while it runs: runs once more after that, before the others", async () => {
    const q = queueOf();
    const auto = q.enqueue("auto");
    await advance(5);
    q.enqueue("once");
    q.runNext(auto, ["buildings"]);
    await advance(100);
    expect(q.runs).toEqual([
      ["auto", [], undefined],
      ["auto", [], ["buildings"]],
      ["once", [], undefined],
    ]);
    expect(q.ends).toEqual([COMPLETED]);
  });

  test("twice: runs twice, and each asker is told once", async () => {
    const q = queueOf();
    const auto = await q.waitingAuto();
    q.runNext(auto, ["flags"]);
    q.runNext(auto, ["buildings"]);
    await advance(100);
    expect(q.runs.map(([, , jobs]) => jobs)).toEqual([
      ["flags"],
      ["buildings"],
    ]);
    expect(q.ends).toEqual([COMPLETED, COMPLETED]);
  });
});

describe("two items asked for: the one asked for last goes first", () => {
  test("while both wait", async () => {
    const q = queueOf();
    const a = await q.waitingAuto(["a"]);
    const b = await q.waitingAuto(["b"]);
    q.runNext(a);
    q.runNext(b);
    await advance(100);
    expect(q.runs.map(([, args]) => args[0])).toEqual(["b", "a"]);
  });

  test.each([
    { order: ["a", "b"], ran: ["a", "b", "a"] },
    { order: ["b", "a"], ran: ["a", "a", "b"] },
  ])("while a runs: $order", async ({ order, ran }) => {
    const q = queueOf();
    const b = await q.waitingAuto(["b"]);
    const a = q.enqueue("auto", ["a"]);
    await advance(5);
    for (const name of order) {
      q.runNext(name === "a" ? a : b);
    }
    await advance(100);
    expect(q.runs.map(([, args]) => args[0])).toEqual([...ran]);
    expect(q.ends).toEqual([COMPLETED, COMPLETED]);
  });
});

describe("an ask that is taken back", () => {
  test("does not run; the item waits for its own time, and other asks stay", async () => {
    const q = queueOf();
    const auto = await q.waitingAuto();
    const own = q.engine.get().queue[0]!.nextRunAt;
    q.engine.pause();
    const ask = { jobs: ["flags"], onEnded: () => q.ends.push(COMPLETED) };
    q.engine.runNext(auto, ask);
    q.engine.withdraw(auto, ask, own);
    q.engine.resume();
    await advance(100);
    expect(q.runs).toEqual([]);
    expect(q.engine.get().queue[0]!.nextRunAt).toBe(own);

    q.engine.pause();
    q.engine.runNext(auto, ask);
    q.runNext(auto, ["buildings"]);
    q.engine.withdraw(auto, ask, null);
    q.engine.resume();
    await advance(100);
    expect(q.runs).toEqual([["auto", [], ["buildings"]]]);
    expect(q.ends).toEqual([COMPLETED]);
  });
});

describe("asked for some jobs only", () => {
  test("that Run alone gets the jobs; the item keeps its settings, and a change meanwhile counts", async () => {
    const q = queueOf();
    const auto = await q.waitingAuto(["old"]);
    q.engine.pause();
    q.runNext(auto, ["buildings"]);
    q.engine.updateArgs(auto, ["new"]);
    q.engine.resume();
    await advance(20);
    expect(q.engine.get().queue[0]?.args).toEqual(["new"]);
    await advance(HOUR);

    expect(q.runs).toEqual([
      ["auto", ["new"], ["buildings"]],
      ["auto", ["new"], undefined],
    ]);
  });
});

describe("the asker is told how the Run ended", () => {
  test("failed, with the message", async () => {
    const q = queueOf();
    q.engine.pause();
    q.runNext(q.enqueue("bad"));
    q.engine.resume();
    await advance(20);
    expect(q.ends).toEqual([{ how: "failed", error: "the panel is not open" }]);
  });

  test("and can ask for the next item at once, before the others due", async () => {
    const q = queueOf();
    const first = await q.waitingAuto();
    const second = await q.waitingAuto();
    q.engine.pause();
    q.enqueue("once");
    q.engine.runNext(first, {
      jobs: ["first"],
      onEnded: () => q.runNext(second, ["second"]),
    });
    q.engine.resume();
    await advance(100);
    expect(q.runs.map(([id, , jobs]) => jobs?.[0] ?? id)).toEqual([
      "first",
      "second",
      "once",
    ]);
  });

  test("an asker that throws holds nothing up", async () => {
    const q = queueOf();
    const auto = await q.waitingAuto();
    q.engine.runNext(auto, {
      onEnded: () => {
        throw new Error("no");
      },
    });
    q.enqueue("once");
    await advance(100);
    expect(q.ran()).toEqual(["auto", "once"]);
  });

  describe("cut off by a freeze", () => {
    test("and it starts over: told so, then how the Run with the same jobs ended", async () => {
      const q = queueOf();
      const auto = await q.waitingAuto();
      q.runNext(auto, ["buildings"]);
      await advance(5);
      q.block(true);
      await q.freeze();
      expect(q.ends).toEqual([{ how: "cut-off", startsOver: true }]);

      q.block(false);
      q.engine.goOn();
      await advance(100);
      expect(q.runs.map(([, , jobs]) => jobs)).toEqual([
        ["buildings"],
        ["buildings"],
      ]);
      expect(q.ends.slice(1)).toEqual([COMPLETED]);
    });

    test("and it goes last in line when the game keeps freezing", async () => {
      const q = queueOf();
      const auto = await q.waitingAuto();
      q.runNext(auto);
      q.enqueue("once");
      await advance(5);
      await q.freeze(true);
      await advance(100);
      expect(q.ran()).toEqual(["auto", "once", "auto"]);
      expect(q.ends).toEqual([{ how: "cut-off", startsOver: true }, COMPLETED]);
    });

    test("and removed before it started over", async () => {
      const q = queueOf();
      const auto = await q.waitingAuto();
      q.runNext(auto);
      await advance(5);
      q.block(true);
      await q.freeze();
      q.engine.remove(auto);
      expect(q.ends).toEqual([
        { how: "cut-off", startsOver: true },
        { how: "removed" },
      ]);
    });

    test("and it does not start over", async () => {
      const q = queueOf();
      q.engine.pause();
      q.runNext(q.enqueue("once"));
      q.engine.resume();
      await advance(5);
      await q.freeze();
      await advance(100);
      expect(q.ends).toEqual([{ how: "cut-off", startsOver: false }]);
    });
  });

  describe("stopped by the player", () => {
    type Queue = ReturnType<typeof queueOf>;
    const STOPS: [string, (q: Queue, itemId: string) => void][] = [
      ["×", (q, itemId) => q.engine.remove(itemId)],
      ["clear all", (q) => q.engine.clear()],
      ["panic", (q) => q.engine.stopAll()],
    ];

    test.each(STOPS)("%s before the Run: removed", async (_, stop) => {
      const q = queueOf();
      const auto = await q.waitingAuto();
      q.enqueue("once");
      await advance(5);
      q.runNext(auto);
      stop(q, auto);
      expect(q.ends).toEqual([{ how: "removed" }]);
      await advance(HOUR);
      expect(q.ran()).toEqual(["once"]);
      expect(q.ends).toHaveLength(1);
    });

    test.each([STOPS[0]!, STOPS[2]!])(
      "%s during the Run: cancelled, for good",
      async (_, stop) => {
        const q = queueOf();
        const auto = await q.waitingAuto();
        q.runNext(auto);
        await advance(5);
        stop(q, auto);
        await advance(HOUR);
        expect(q.ran()).toEqual(["auto"]);
        expect(q.ends).toEqual([{ how: "cancelled", runsAgain: false }]);
      }
    );

    test("clear all during the Run leaves it alone: completed", async () => {
      const q = queueOf();
      const auto = await q.waitingAuto();
      q.runNext(auto);
      await advance(5);
      q.engine.clear();
      await advance(100);
      expect(q.ends).toEqual([COMPLETED]);
    });

    test.each(STOPS)(
      "%s during a Run, asked for the one after it: removed",
      async (_, stop) => {
        const q = queueOf();
        const auto = q.enqueue("auto");
        await advance(5);
        q.runNext(auto);
        stop(q, auto);
        await advance(100);
        expect(q.ran()).toEqual(["auto"]);
        expect(q.ends).toEqual([{ how: "removed" }]);
      }
    );

    test("pause during the Run: cancelled, and the same Run again first after the resume", async () => {
      const q = queueOf();
      const auto = await q.waitingAuto();
      q.runNext(auto, ["buildings"]);
      await advance(5);
      q.enqueue("once");
      q.engine.pause();
      await advance(HOUR);
      expect(q.ends).toEqual([{ how: "cancelled", runsAgain: true }]);

      q.engine.resume();
      await advance(100);
      expect(q.runs).toEqual([
        ["auto", [], ["buildings"]],
        ["auto", [], ["buildings"]],
        ["once", [], undefined],
      ]);
      expect(q.ends.slice(1)).toEqual([COMPLETED]);
    });
  });

  test("clear all while a paused Run waits to run again: removed", async () => {
    const q = queueOf();
    const auto = await q.waitingAuto();
    q.runNext(auto);
    await advance(5);
    q.engine.pause();
    await advance(200);
    q.engine.clear();
    q.engine.resume();
    await advance(100);
    expect(q.ran()).toEqual(["auto"]);
    expect(q.ends).toEqual([
      { how: "cancelled", runsAgain: true },
      { how: "removed" },
    ]);
  });

  test("an asker that empties the Queue on the end of its Run: nothing more runs", async () => {
    const q = queueOf();
    const auto = await q.waitingAuto();
    const other = await q.waitingAuto();
    q.engine.pause();
    q.runNext(other);
    q.engine.runNext(auto, { onEnded: () => q.engine.clear() });
    q.engine.resume();
    await advance(HOUR);
    expect(q.ran()).toEqual(["auto"]);
    expect(q.ends).toEqual([{ how: "removed" }]);
  });

  test("pause during a Run nobody asked for: it runs again whole before the one asked for", async () => {
    const q = queueOf();
    const auto = await q.waitingAuto();
    await advance(HOUR - 5);
    q.runNext(auto, ["buildings"]);
    q.engine.pause();
    await advance(20);
    expect(q.ends).toEqual([]);
    q.engine.resume();
    await advance(100);
    expect(q.runs.map(([, , jobs]) => jobs)).toEqual([
      undefined,
      undefined,
      ["buildings"],
    ]);
    expect(q.ends).toEqual([COMPLETED]);
  });

  test("an item that ends by itself before the Run asked for: removed", async () => {
    const q = queueOf();
    const once = q.enqueue("once");
    await advance(5);
    q.runNext(once);
    await advance(100);
    expect(q.ran()).toEqual(["once"]);
    expect(q.ends).toEqual([{ how: "removed" }]);
  });
});
