import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { ScriptMap } from "../../types/scripts";
import type { Game } from "../game/game";
import {
  type GameAdapter,
  openGameRun,
  type RunBinding,
} from "../game/game-run";
import type { Probe, ProbeOptions } from "../game/probe";
import type { ScriptDescriptor } from "../scripts/define-script";
import {
  type CancellationToken,
  delay,
  OperationCancelledError,
} from "../utils/cancellation-token";
import { runContext } from "../utils/run-context";
import {
  createQueueEngine,
  type QueueEngine,
  type QueueEngineDeps,
} from "./engine";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The test's own wait: the Queue's timers and clock are fake (ADR 0043), so
 * the wait moves them on `ms` and runs every timer and Run it brings due,
 * however busy the machine is.
 */
const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

/** Fake timers and `Date.now()` for a describe's tests. */
const onFakeClock = () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });
};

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
const fakeQueue = (
  scripts: (runs: string[]) => ScriptDescriptor[],
  adapter: GameAdapter = { create: () => ({}) as Game, cancel: () => {} },
  deps: Partial<QueueEngineDeps> = {}
) => {
  const runs: string[] = [];
  const transcriptStarts: string[] = [];
  const engine = createQueueEngine({
    openRun: (run, options) => openGameRun(adapter, run, options),
    openProbeRun: () => {
      throw new Error("no Probes in this test");
    },
    emit: () => {},
    addNotice: () => {},
    isBlocked: () => false,
    transcript: {
      begin: (ctx) => transcriptStarts.push(ctx.runId),
      end: () => {},
    },
    ...deps,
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
  onFakeClock();

  test("a Run that returns a next-run time puts the same Queue item back at that time", async () => {
    const q = fakeQueue((runs) => [comesBack(runs, 40, 2)]);

    const itemId = q.enqueue("cycle");
    await advance(10);
    expect(q.runs).toEqual(["cycle"]);
    const waiting = q.engine.get().queue;
    expect(waiting.map((i) => [i.itemId, i.status])).toEqual([
      [itemId, "queued"],
    ]);
    expect(waiting[0]!.nextRunAt).toBeGreaterThan(Date.now());

    await advance(120);
    expect(q.runs).toEqual(["cycle", "cycle", "cycle"]);
    expect(q.transcriptStarts).toEqual([itemId, itemId, itemId]);
    expect(q.engine.get().queue).toEqual([]);
  });

  test("tells of an item that the player takes out, and not of one that the app does", async () => {
    const removed: string[] = [];
    const q = fakeQueue((runs) => [comesBack(runs, 1000)], undefined, {
      onRemoved: ({ itemId }) => removed.push(itemId),
    });
    const byApp = q.enqueue("cycle");
    const byPlayer = q.enqueue("cycle");
    await advance(10);
    q.engine.remove(byApp, { isByApp: true });
    expect(removed).toEqual([]);
    q.engine.remove(byPlayer);
    expect(removed).toEqual([byPlayer]);
    expect(q.engine.get().queue).toEqual([]);
  });

  test("nor of one that its failed Run takes out", async () => {
    const removed: string[] = [];
    const q = fakeQueue(
      () => [
        script("cycle", async () => {
          throw new Error("the game is gone");
        }),
      ],
      undefined,
      { onRemoved: ({ itemId }) => removed.push(itemId) }
    );
    q.enqueue("cycle");
    await advance(10);
    expect(q.engine.get().queue).toEqual([]);
    expect(removed).toEqual([]);
  });

  test("a Run finds the folder of its Kept Frames in its context", async () => {
    const folders: unknown[] = [];
    const q = fakeQueue(
      () => [
        script("cycle", async () => {
          folders.push(runContext.getStore()?.keptFrameDir?.());
        }),
      ],
      undefined,
      {
        transcript: {
          begin: () => {},
          end: () => {},
          keptFrameDir: (runId) => `${runId}-frames`,
        },
      }
    );
    const itemId = q.enqueue("cycle");
    await advance(10);
    expect(folders).toEqual([`${itemId}-frames`]);
  });

  test("tells of the end of every Run, ad-hoc ones too, before whoever asked for it", async () => {
    const told: unknown[] = [];
    const q = fakeQueue(
      () => [
        script("auto", async () => ({ nextRunAt: Date.now() + 60_000 })),
        script("bad", async () => {
          throw new Error("no way");
        }),
        script("long", ({ token }) => untilCancelled(token)),
      ],
      undefined,
      {
        onRunEnded: (run) => {
          told.push(run);
          throw new Error("the listener's own");
        },
      }
    );
    const itemId = q.enqueue("auto", ["auto"]);
    await advance(5);
    const completed = { how: "completed", result: expect.anything() };
    const startedAt = expect.any(Number);
    expect(told).toEqual([
      {
        scriptId: "auto",
        args: ["auto"],
        jobs: undefined,
        startedAt,
        end: completed,
      },
    ]);

    q.engine.runNext(itemId, {
      jobs: ["flags"],
      onEnded: () => told.push("whoever asked"),
    });
    // For the Run after this one.
    q.engine.updateArgs(itemId, ["auto"]);
    await advance(5);
    expect(told.slice(1)).toEqual([
      {
        scriptId: "auto",
        args: ["auto"],
        jobs: ["flags"],
        startedAt,
        end: completed,
      },
      "whoever asked",
    ]);

    q.enqueue("bad");
    await advance(5);
    expect(told.at(-1)).toMatchObject({ end: { how: "failed" } });
    q.engine.runAdhoc("bad" as keyof ScriptMap, ["x"]);
    await advance(5);
    expect(told.at(-1)).toEqual({
      scriptId: "bad",
      args: ["x"],
      startedAt,
      end: { how: "failed", error: "no way" },
    });
    const long = q.engine.runAdhoc("long" as keyof ScriptMap, []).itemId;
    await advance(5);
    q.engine.remove(long);
    await advance(5);
    expect(told.at(-1)).toMatchObject({ end: { how: "cancelled" } });
    expect(told).toHaveLength(6);
  });

  test("other Queue items run while it waits", async () => {
    const q = fakeQueue((runs) => [
      comesBack(runs, 40, 1),
      script("other", async () => {
        runs.push("other");
      }),
    ]);

    q.enqueue("cycle");
    await advance(10);
    q.enqueue("other");
    await advance(10);
    expect(q.runs).toEqual(["cycle", "other"]);

    await advance(60);
    expect(q.runs).toEqual(["cycle", "other", "cycle"]);
  });

  test("a Run that comes back at once goes behind the Queue items already due, so they run between its Runs (#267)", async () => {
    let block = true;
    const q = fakeQueue((runs) => [
      script("cycle", async () => {
        runs.push("cycle");
        // The first Run holds the Game window while "other" comes due.
        while (block && runs.length === 1) {
          await sleep(2);
        }
        return runs.filter((r) => r === "cycle").length < 3
          ? { nextRunAt: Date.now() }
          : undefined;
      }),
      script("other", async () => {
        runs.push("other");
      }),
    ]);

    q.enqueue("cycle");
    await advance(5);
    q.enqueue("other");
    block = false;
    await advance(40);

    expect(q.runs).toEqual(["cycle", "other", "cycle", "cycle"]);
  });

  test("a Run that returns no next-run time runs once", async () => {
    const q = fakeQueue((runs) => [
      script("once", async () => {
        runs.push("once");
        return { something: "else" };
      }),
    ]);

    q.enqueue("once");
    await advance(30);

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
    await advance(80);

    expect(q.runs).toEqual(["traps", "traps", "traps"]);
    expect(q.engine.get().queue.map((i) => i.itemId)).toEqual([itemId]);
  });

  test("new args for a waiting item: the same item's next Run takes them, at its own time", async () => {
    const seen: unknown[] = [];
    const q = fakeQueue(() => [
      script("cycle", async ({ args }) => {
        seen.push(args[0]);
        return seen.length < 2 ? { nextRunAt: Date.now() + 30 } : undefined;
      }),
    ]);

    const itemId = q.enqueue("cycle", ["old"]);
    await advance(10);
    const at = q.engine.get().queue[0]!.nextRunAt;
    expect(q.engine.updateArgs(itemId, ["new"])).toBe(true);
    expect(q.engine.get().queue[0]).toMatchObject({
      itemId,
      args: ["new"],
      nextRunAt: at,
    });
    await advance(60);

    expect(seen).toEqual(["old", "new"]);
  });

  test("new args for an item not in the Queue: refused", () => {
    const q = fakeQueue(() => []);
    expect(q.engine.updateArgs("gone", [1])).toBe(false);
  });

  test("removing the item while it waits stops it from coming back", async () => {
    const q = fakeQueue((runs) => [comesBack(runs, 30)]);

    const itemId = q.enqueue("cycle");
    await advance(10);
    q.engine.remove(itemId);
    await advance(60);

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
    await advance(5);
    q.engine.remove(itemId);
    await advance(60);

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
    await advance(5);
    const stopped = q.engine.stopAll();
    await advance(60);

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
    await advance(20);
    expect(q.runs).toEqual(["cycle", "cycle"]);
    q.engine.pause();
    await advance(20);
    q.engine.resume();
    await advance(20);

    expect(q.runs).toEqual(["cycle", "cycle", "cycle"]);
    expect(q.engine.get().queue.map((i) => i.itemId)).toEqual([itemId]);
  });
});

const HOUR = 3_600_000;
/** How long a Run of `slowQueue` still takes to end once it saw the cancel. */
const ENDING_MS = 500;
/** More than a Script's `delay` takes to see the cancel. */
const SEEN_MS = 120;

/** A Queue whose Scripts wait for hours and, once cancelled, end slowly. */
const slowQueue = () => {
  const inProgress = new Set<string>();
  let most = 0;
  const waits = (runs: string[], id: string) =>
    script(
      id,
      async ({ token }) => {
        runs.push(id);
        inProgress.add(id);
        most = Math.max(most, inProgress.size);
        try {
          await delay(HOUR, token);
        } finally {
          await sleep(ENDING_MS);
          inProgress.delete(id);
        }
      },
      { isAuto: () => true }
    );
  const q = fakeQueue((runs) => [waits(runs, "first"), waits(runs, "second")]);
  return {
    ...q,
    inProgress: () => [...inProgress],
    /** The most Runs that were in progress at once. */
    most: () => most,
  };
};

describe("pause and resume while a Run is in progress", () => {
  onFakeClock();

  test("a pause stops a Script that waits, and nothing starts until the resume", async () => {
    const q = slowQueue();
    q.enqueue("first");
    q.enqueue("second");
    await advance(5);

    q.engine.pause();
    await advance(ENDING_MS + SEEN_MS);
    expect(q.inProgress()).toEqual([]);
    expect(q.engine.get()).toMatchObject({
      engineState: "paused",
      runningItem: null,
    });
    await advance(HOUR);
    expect(q.runs).toEqual(["first"]);

    q.engine.resume();
    await advance(5);
    expect(q.runs).toEqual(["first", "first"]);
  });

  test("a resume before the cancelled Run has ended starts no second Run beside it (#684)", async () => {
    const q = slowQueue();
    q.enqueue("first");
    q.enqueue("second");
    await advance(5);

    q.engine.pause();
    q.engine.resume();
    await advance(ENDING_MS - 10);
    expect(q.runs).toEqual(["first"]);
    expect(q.engine.get()).toMatchObject({
      engineState: "running",
      runningItem: { scriptId: "first" },
    });

    await advance(SEEN_MS);
    expect(q.runs).toEqual(["first", "first"]);
    expect(q.most()).toBe(1);
  });

  test("nor does what the player adds or asks for meanwhile", async () => {
    const q = slowQueue();
    q.enqueue("first");
    await advance(5);

    q.engine.pause();
    q.engine.resume();
    q.engine.runNext(q.enqueue("second"));
    await advance(ENDING_MS - 10);
    expect(q.runs).toEqual(["first"]);

    await advance(SEEN_MS);
    expect(q.runs).toEqual(["first", "second"]);
    expect(q.most()).toBe(1);
  });

  test("a pause again before it has ended holds", async () => {
    const q = slowQueue();
    q.enqueue("first");
    await advance(5);

    q.engine.pause();
    q.engine.resume();
    q.engine.pause();
    await advance(HOUR);
    expect(q.runs).toEqual(["first"]);
    expect(q.engine.get()).toMatchObject({
      engineState: "paused",
      runningItem: null,
      queue: [{ scriptId: "first", status: "queued" }],
    });
  });

  for (const resumes of [false, true]) {
    test(`clear all before the cancelled Run has ended takes its item out too${resumes ? ", also after a resume" : ""}`, async () => {
      const q = slowQueue();
      q.enqueue("first");
      q.enqueue("second");
      await advance(5);

      q.engine.pause();
      if (resumes) {
        q.engine.resume();
      }
      q.engine.clear();
      expect(q.engine.get().queue).toEqual([]);
      q.engine.resume();
      await advance(HOUR);
      expect(q.runs).toEqual(["first"]);
      expect(q.engine.get()).toMatchObject({ engineState: "idle", queue: [] });
    });
  }

  test("clear all leaves a Run in progress that was not cancelled", async () => {
    const q = slowQueue();
    const first = q.enqueue("first");
    q.enqueue("second");
    await advance(5);
    q.engine.clear();
    expect(q.engine.get().queue.map((i) => i.itemId)).toEqual([first]);
  });

  test("panic after an early resume cancels whatever runs (#684)", async () => {
    const q = slowQueue();
    q.enqueue("first");
    q.enqueue("second");
    await advance(5);

    q.engine.pause();
    q.engine.resume();
    // The cancelled Run has ended by now and the next one is in progress.
    await advance(ENDING_MS + SEEN_MS);
    expect(q.inProgress()).toHaveLength(1);
    q.engine.stopAll();
    await advance(ENDING_MS + SEEN_MS);
    expect(q.inProgress()).toEqual([]);
    expect(q.engine.get()).toMatchObject({ engineState: "idle", queue: [] });
  });
});

/** A Game whose clicks refuse once the Run is cancelled, and a cleanup Game that ignores it. */
const cleanupAdapter = () => {
  const clicks: string[] = [];
  const adapter: GameAdapter = {
    create: ({ token }) =>
      ({
        click: async () => {
          token.throwIfCancelled();
          clicks.push("run");
        },
      }) as unknown as Game,
    cancel: () => {},
    cleanup: () => ({
      click: async () => {
        clicks.push("cleanup");
      },
      readSlots: async () => ({ slots: [], timedOut: false }),
    }),
  };
  return { adapter, clicks };
};

describe("exit cleanups", () => {
  onFakeClock();

  const POINT = { x: 1, y: 1 };

  test("a cancelled Run's cleanup still clicks, on a Game that ignores the cancel", async () => {
    const { adapter, clicks } = cleanupAdapter();
    const q = fakeQueue(
      (runs) => [
        script("move", async ({ token, onExit }) => {
          runs.push("move");
          onExit(async (game) => game.click(POINT));
          return untilCancelled(token);
        }),
      ],
      adapter
    );

    const itemId = q.enqueue("move");
    await advance(5);
    q.engine.remove(itemId);
    await advance(30);

    expect(clicks).toEqual(["cleanup"]);
  });

  test("a failed Run's cleanup runs too", async () => {
    const { adapter, clicks } = cleanupAdapter();
    const q = fakeQueue(
      () => [
        script("move", async ({ onExit }) => {
          onExit(async (game) => game.click(POINT));
          throw new Error("boom");
        }),
      ],
      adapter
    );

    q.enqueue("move");
    await advance(20);

    expect(clicks).toEqual(["cleanup"]);
  });

  test("a cleanup the Script removed itself does not run", async () => {
    const { adapter, clicks } = cleanupAdapter();
    const q = fakeQueue(
      () => [
        script("move", async ({ game, onExit }) => {
          const remove = onExit(async (g) => g.click(POINT));
          await game.click(POINT);
          remove();
        }),
      ],
      adapter
    );

    q.enqueue("move");
    await advance(20);

    expect(clicks).toEqual(["run"]);
  });
});

/** Holds every Probe call until `release` lets them answer. */
let release: () => void = () => {};
let held = Promise.resolve();
const hold = () => {
  held = new Promise((resolve) => {
    release = resolve;
  });
};

/** Rejects a Run's held Probe calls, as the backend does on cancel. */
const cancellers = new Map<string, () => void>();

const fakeProbe = ({ runId }: RunBinding): Probe => {
  const cancelled = new Promise<never>((_, reject) =>
    cancellers.set(runId, () => reject(new OperationCancelledError()))
  );
  cancelled.catch(() => {});
  const answer = async <T>(value: T): Promise<T> => {
    await Promise.race([held, cancelled]);
    return value;
  };
  return {
    look: () => answer({ sightings: [], best: 0.5, debugPaths: null as null }),
    snapshot: () => answer({ path: "/frames/a.png" }),
    classify: () => answer([]),
    readSlots: () => answer({ slots: [], timedOut: false }),
    readText: () => answer({ text: "", places: [] }),
    readTexts: () => answer({ texts: [] }),
    click: () => answer(undefined),
    drag: () => answer(undefined),
    key: () => answer(undefined),
    scroll: () => answer(undefined),
    hover: () => answer(undefined),
    template: (cut) =>
      answer({
        path: cut.saveTo,
        frame: "/frames/a.png",
        check: { sightings: [], best: 1 },
      }),
  };
};

/** The options each Probe Run was opened with, in order. */
const probeRunOptions: (ProbeOptions | undefined)[] = [];

const probeAdapter: GameAdapter = {
  create: () => ({}) as Game,
  cancel: (runId) => cancellers.get(runId)?.(),
};

/** A Queue whose Probes answer from `fakeProbe`; `transcript` logs Runs. */
const probeQueue = () => {
  const transcript: string[][] = [];
  const engine = createQueueEngine({
    openRun: (run, options) => openGameRun(probeAdapter, run, options),
    openProbeRun: (options) => {
      probeRunOptions.push(options);
      const run = openGameRun(probeAdapter);
      return { ...run, probe: fakeProbe(run) };
    },
    emit: () => {},
    addNotice: () => {},
    isBlocked: () => false,
    transcript: {
      begin: (ctx) => transcript.push(["start", ctx.runId, ctx.scriptName]),
      end: (ctx, outcome) => transcript.push(["end", ctx.runId, outcome]),
    },
  });
  /** A script that runs until its Run is cancelled. */
  engine.registerScripts([
    script("waiting", ({ token }) => delay(60_000, token)),
  ]);
  engines.push(engine);
  return { engine, transcript };
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("queue engine: Probes", () => {
  afterEach(() => {
    release();
  });

  test("a Probe on a saved Frame opens its Run with that Frame file", async () => {
    const { engine } = probeQueue();
    probeRunOptions.length = 0;
    await engine.runProbe("look", [{ image: "a" }], { frame: "C:/f.png" });
    await engine.runProbe("snapshot", []);
    expect(probeRunOptions).toEqual([{ frame: "C:/f.png" }, {}]);
  });

  test("runs a Probe as its own ad-hoc Run with a transcript", async () => {
    const { engine, transcript } = probeQueue();
    hold();
    const pending = engine.runProbe("look", [{ image: "ui/codex" }]);
    await flush();

    const [running] = engine.adhoc();
    expect(running).toMatchObject({ scriptName: "Probe look", probe: true });

    release();
    const outcome = await pending;

    expect(outcome).toEqual({
      runId: running!.itemId,
      result: { sightings: [], best: 0.5, debugPaths: null },
    });
    expect(engine.adhoc()).toEqual([]);
    expect(transcript).toEqual([
      ["start", running!.itemId, "Probe look"],
      ["end", running!.itemId, "completed"],
    ]);
  });

  test("answers null for an input Probe", async () => {
    const { engine } = probeQueue();
    expect(await engine.runProbe("click", [{ x: 1, y: 2 }])).toMatchObject({
      result: null,
    });
  });

  test("refuses an input Probe while a Queue Run is in progress, and lets a look through", async () => {
    const { engine } = probeQueue();
    const { itemId } = engine.enqueue("waiting" as keyof ScriptMap, []);
    await flush();

    expect(await engine.runProbe("drag", [])).toEqual({ refusedBy: itemId });
    expect(await engine.runProbe("snapshot", [])).toMatchObject({
      result: { path: "/frames/a.png" },
    });
  });

  test("refuses an input Probe while an ad-hoc script Run is in progress", async () => {
    const { engine } = probeQueue();
    const { itemId } = engine.runAdhoc("waiting" as keyof ScriptMap, []);

    expect(await engine.runProbe("key", [27])).toEqual({ refusedBy: itemId });
  });

  test("does not refuse an input Probe while another Probe is in progress", async () => {
    const { engine } = probeQueue();
    hold();
    const first = engine.runProbe("look", [{ image: "a" }]);
    await flush();
    const second = engine.runProbe("click", [{ x: 1, y: 2 }]);
    release();

    expect(await second).toMatchObject({ result: null });
    expect(await first).toMatchObject({ result: { best: 0.5 } });
  });

  test("stops a running Probe on panic, ending its transcript as cancelled", async () => {
    const { engine, transcript } = probeQueue();
    hold();
    const pending = engine.runProbe("scroll", [{ x: 0, y: 0 }, 1]);
    await flush();
    const [running] = engine.adhoc();

    expect(engine.stopAll()).toEqual([running!.itemId]);
    await expect(pending).rejects.toBeInstanceOf(OperationCancelledError);
    await flush();
    expect(transcript.at(-1)).toEqual(["end", running!.itemId, "cancelled"]);
  });
});

describe("what comes before a Run's own next one (#758)", () => {
  onFakeClock();
  const MIN = 60_000;

  /** `cycle` works for 3 minutes, comes back at once and notes what it hears;
   *  `other` comes back in 20 minutes. */
  const station = (deps: Partial<QueueEngineDeps> = {}, isAuto = true) => {
    const heard: (string | null | undefined)[] = [];
    const q = fakeQueue(
      (runs) => [
        script(
          "cycle",
          async ({ token, beforeNextRun }) => {
            await delay(3 * MIN, token);
            const before = beforeNextRun?.(Date.now());
            heard.push(before);
            runs.push(before === null ? "cycle" : "cycle, home");
            return { nextRunAt: Date.now() };
          },
          { isAuto: () => isAuto }
        ),
        script(
          "other",
          async () => {
            runs.push("other");
            return { nextRunAt: Date.now() + 20 * MIN };
          },
          { isAuto: () => true }
        ),
      ],
      undefined,
      deps
    );
    return { ...q, heard };
  };

  test("nothing, for the only item", async () => {
    const q = station();
    q.enqueue("cycle");
    await advance(9 * MIN + 100);
    expect(q.heard).toEqual([null, null, null]);
  });

  test("an Auto that came due during a Run has its turn right after that Run, for hours", async () => {
    const q = station();
    q.enqueue("other");
    q.enqueue("cycle");
    await advance(5 * 60 * MIN);
    // Each turn of `other` comes right after a Run that was told of it.
    const turns = q.runs.flatMap((id, i) => (id === "other" ? [i] : []));
    expect(turns.length).toBeGreaterThan(12);
    expect(turns.slice(1).every((i) => q.runs[i - 1] === "cycle, home")).toBe(
      true
    );
    // And no other Run was.
    expect(q.runs.filter((id) => id === "cycle, home")).toHaveLength(
      turns.length - (q.runs.at(-1) === "cycle, home" ? 0 : 1)
    );
    expect(q.heard).toContain("other has its turn before it");
  });

  test("not an Auto that waits for a Save after an app start", async () => {
    const q = station();
    q.engine.restore([{ itemId: "back", scriptId: "other", args: [] }], {
      isPaused: false,
    });
    q.enqueue("cycle");
    await advance(3 * MIN + 100);
    expect(q.heard).toEqual([null]);
  });

  test("the day's plan: for a Run it asked for, and while it goes on", async () => {
    let isPlaying = false;
    const q = station({ isDayPlaying: () => isPlaying });
    const itemId = q.enqueue("cycle");
    q.engine.runNext(itemId);
    await advance(3 * MIN + 100);
    await advance(3 * MIN);
    isPlaying = true;
    await advance(3 * MIN);
    const PLAN = "the Daily plan is not over";
    expect(q.heard).toEqual([PLAN, null, PLAN]);
  });

  test("an item that waits for its step has no next Run of its own", async () => {
    let isHeld = false;
    const q = station({ isHeld: () => isHeld });
    q.enqueue("cycle");
    await advance(MIN);
    isHeld = true;
    await advance(3 * MIN);
    expect(q.heard).toEqual(["the Daily plan is not over"]);
  });

  test("nor has one that is not an Auto", async () => {
    const q = station({}, false);
    q.enqueue("cycle");
    await advance(3 * MIN + 100);
    expect(q.heard).toEqual(["it does not run again by itself"]);
  });

  test("a Run outside the Queue is told nothing", async () => {
    const q = station();
    q.engine.runAdhoc("cycle" as keyof ScriptMap, []);
    await advance(3 * MIN + 100);
    expect(q.heard).toEqual([undefined]);
  });
});
