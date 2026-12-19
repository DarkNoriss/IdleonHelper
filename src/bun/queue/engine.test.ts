import { afterEach, describe, expect, test } from "bun:test";
import type { ScriptMap } from "../../types/scripts";
import type { Game } from "../game/game";
import { openGameRun } from "../game/game-run";
import type { ScriptDescriptor } from "../scripts/define-script";
import {
  type CancellationToken,
  OperationCancelledError,
} from "../utils/cancellation-token";
import { createQueueEngine, type QueueEngine } from "./engine";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits until the Run is cancelled, then throws like a cancelled Game call. */
const untilCancelled = async (token: CancellationToken): Promise<never> => {
  while (!token.isCancelled()) {
    await sleep(2);
  }
  throw new OperationCancelledError();
};

const engines: QueueEngine[] = [];
afterEach(() => {
  for (const engine of engines.splice(0)) {
    engine.stopAll();
  }
});

const script = (
  id: string,
  run: ScriptDescriptor["run"],
  extra: Partial<ScriptDescriptor> = {}
): ScriptDescriptor => ({ id, name: id, recurring: false, run, ...extra });

/** A Queue on a fake Game; `runs` lists each Run's script id in order. */
const fakeQueue = (scripts: (runs: string[]) => ScriptDescriptor[]) => {
  const runs: string[] = [];
  const transcriptStarts: string[] = [];
  const engine = createQueueEngine({
    openRun: (run, options) =>
      openGameRun(
        { create: () => ({}) as Game, cancel: () => {} },
        run,
        options
      ),
    emit: () => {},
    transcript: {
      begin: (ctx) => transcriptStarts.push(ctx.runId),
      end: () => {},
    },
  });
  engine.registerScripts(scripts(runs));
  engines.push(engine);
  const enqueue = (id: string, args: unknown[] = []) =>
    engine.enqueue(id as keyof ScriptMap, args).itemId;
  return { engine, runs, transcriptStarts, enqueue };
};

/** Returns a next-run time `ms` from now on each of its first `times` Runs. */
const comesBack = (runs: string[], ms: number, times = Infinity) => {
  let count = 0;
  return script("cycle", async () => {
    count += 1;
    runs.push("cycle");
    return count <= times ? { nextRunAt: Date.now() + ms } : undefined;
  });
};

describe("queue engine", () => {
  test("a Run that returns a next-run time puts the same Queue item back at that time", async () => {
    const q = fakeQueue((runs) => [comesBack(runs, 40, 2)]);

    const itemId = q.enqueue("cycle");
    await sleep(10);
    expect(q.runs).toEqual(["cycle"]);
    const waiting = q.engine.get().queue;
    expect(waiting.map((i) => [i.itemId, i.status])).toEqual([
      [itemId, "queued"],
    ]);
    expect(waiting[0]!.nextRunAt).toBeGreaterThan(Date.now());

    await sleep(120);
    expect(q.runs).toEqual(["cycle", "cycle", "cycle"]);
    expect(q.transcriptStarts).toEqual([itemId, itemId, itemId]);
    expect(q.engine.get().queue).toEqual([]);
  });

  test("other Queue items run while it waits", async () => {
    const q = fakeQueue((runs) => [
      comesBack(runs, 40, 1),
      script("other", async () => {
        runs.push("other");
      }),
    ]);

    q.enqueue("cycle");
    await sleep(10);
    q.enqueue("other");
    await sleep(10);
    expect(q.runs).toEqual(["cycle", "other"]);

    await sleep(60);
    expect(q.runs).toEqual(["cycle", "other", "cycle"]);
  });

  test("a Run that returns no next-run time runs once", async () => {
    const q = fakeQueue((runs) => [
      script("once", async () => {
        runs.push("once");
        return { something: "else" };
      }),
    ]);

    q.enqueue("once");
    await sleep(30);

    expect(q.runs).toEqual(["once"]);
    expect(q.engine.get().queue).toEqual([]);
  });

  test("a recurring Script still comes back on its interval from args", async () => {
    const q = fakeQueue((runs) => [
      script(
        "traps",
        async () => {
          runs.push("traps");
        },
        { recurring: true, intervalFromArgs: (args) => args[0] as number }
      ),
    ]);

    const itemId = q.enqueue("traps", [30]);
    await sleep(80);

    expect(q.runs).toEqual(["traps", "traps", "traps"]);
    expect(q.engine.get().queue.map((i) => i.itemId)).toEqual([itemId]);
  });

  test("removing the item while it waits stops it from coming back", async () => {
    const q = fakeQueue((runs) => [comesBack(runs, 30)]);

    const itemId = q.enqueue("cycle");
    await sleep(10);
    q.engine.remove(itemId);
    await sleep(60);

    expect(q.runs).toEqual(["cycle"]);
    expect(q.engine.get().queue).toEqual([]);
  });

  test("removing the item mid-Run stops it from coming back", async () => {
    const q = fakeQueue((runs) => [
      // Ignores the cancel and still asks to come back.
      script("cycle", async () => {
        runs.push("cycle");
        await sleep(20);
        return { nextRunAt: Date.now() };
      }),
    ]);

    const itemId = q.enqueue("cycle");
    await sleep(5);
    q.engine.remove(itemId);
    await sleep(60);

    expect(q.runs).toEqual(["cycle"]);
    expect(q.engine.get().queue).toEqual([]);
  });

  test("stopping everything (panic) mid-Run stops the item from coming back", async () => {
    const q = fakeQueue((runs) => [
      script("cycle", async ({ token }) => {
        runs.push("cycle");
        return untilCancelled(token);
      }),
      script("other", async () => {
        runs.push("other");
      }),
    ]);

    const cycleId = q.enqueue("cycle");
    const otherId = q.enqueue("other");
    await sleep(5);
    const stopped = q.engine.stopAll();
    await sleep(60);

    expect(stopped.sort()).toEqual([cycleId, otherId].sort());
    expect(q.runs).toEqual(["cycle"]);
    expect(q.engine.get()).toMatchObject({ engineState: "idle", queue: [] });
  });

  test("a paused mid-Run item that came back before runs again on resume", async () => {
    const q = fakeQueue((runs) => [
      script("cycle", async ({ token }) => {
        runs.push("cycle");
        if (runs.length === 2) {
          await untilCancelled(token);
        }
        return { nextRunAt: Date.now() + (runs.length === 1 ? 0 : 10_000) };
      }),
    ]);

    const itemId = q.enqueue("cycle");
    await sleep(20);
    expect(q.runs).toEqual(["cycle", "cycle"]);
    q.engine.pause();
    await sleep(20);
    q.engine.resume();
    await sleep(20);

    expect(q.runs).toEqual(["cycle", "cycle", "cycle"]);
    expect(q.engine.get().queue.map((i) => i.itemId)).toEqual([itemId]);
  });
});
