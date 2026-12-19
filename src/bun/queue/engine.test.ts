import { afterEach, describe, expect, it, mock } from "bun:test";
import { AsyncLocalStorage } from "node:async_hooks";
import type { RunBinding } from "../game/game-run";
import type { Probe } from "../game/probe";
import type { ScriptDescriptor } from "../scripts/define-script";
import { delay, OperationCancelledError } from "../utils/cancellation-token";

/** Transcript lines the engine wrote, as [phase, runId, name or outcome]. */
const transcript: string[][] = [];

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
    click: () => answer(undefined),
    drag: () => answer(undefined),
    key: () => answer(undefined),
    scroll: () => answer(undefined),
  };
};

mock.module("../backend/backend-client", () => ({
  liveGameAdapter: {
    create: () => ({}),
    cancel: (runId: string) => cancellers.get(runId)?.(),
  },
  liveProbe: fakeProbe,
}));
mock.module("../state-hub", () => ({ setState: () => {} }));
mock.module("../utils/index", () => ({
  logger: { log: () => {}, warn: () => {}, error: () => {} },
  runContext: new AsyncLocalStorage(),
  beginRun: (ctx: { runId: string; scriptName: string }) =>
    transcript.push(["start", ctx.runId, ctx.scriptName]),
  endRun: (ctx: { runId: string }, outcome: string) =>
    transcript.push(["end", ctx.runId, outcome]),
}));

const { queueEngine } = await import("./engine");

/** A script that runs until its Run is cancelled. */
const waiting: ScriptDescriptor = {
  id: "waiting",
  name: "Waiting",
  recurring: false,
  run: ({ token }) => delay(60_000, token),
};
queueEngine.registerScripts([waiting]);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(async () => {
  queueEngine.cancelAdhoc();
  for (const item of queueEngine.get().queue) {
    queueEngine.remove(item.itemId);
  }
  release();
  // A cancelled script Run notices within the delay's 100 ms poll.
  while (queueEngine.adhoc().length > 0 || queueEngine.get().runningItem) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  transcript.length = 0;
});

describe("queue engine: Probes", () => {
  it("runs a Probe as its own ad-hoc Run with a transcript", async () => {
    hold();
    const pending = queueEngine.runProbe("look", [{ image: "ui/codex" }]);
    await flush();

    const [running] = queueEngine.adhoc();
    expect(running).toMatchObject({ scriptName: "Probe look", probe: true });

    release();
    const outcome = await pending;

    expect(outcome).toEqual({
      runId: running!.itemId,
      result: { sightings: [], best: 0.5, debugPaths: null },
    });
    expect(queueEngine.adhoc()).toEqual([]);
    expect(transcript).toEqual([
      ["start", running!.itemId, "Probe look"],
      ["end", running!.itemId, "completed"],
    ]);
  });

  it("answers null for an input Probe", async () => {
    expect(await queueEngine.runProbe("click", [{ x: 1, y: 2 }])).toMatchObject(
      { result: null }
    );
  });

  it("refuses an input Probe while a Queue Run is in progress, and lets a look through", async () => {
    const { itemId } = queueEngine.enqueue("waiting" as never, []);
    await flush();

    expect(await queueEngine.runProbe("drag", [])).toEqual({
      refusedBy: itemId,
    });
    expect(await queueEngine.runProbe("snapshot", [])).toMatchObject({
      result: { path: "/frames/a.png" },
    });
  });

  it("refuses an input Probe while an ad-hoc script Run is in progress", async () => {
    const { itemId } = queueEngine.runAdhoc("waiting" as never, []);

    expect(await queueEngine.runProbe("key", [27])).toEqual({
      refusedBy: itemId,
    });
  });

  it("does not refuse an input Probe while another Probe is in progress", async () => {
    hold();
    const first = queueEngine.runProbe("look", [{ image: "a" }]);
    await flush();
    const second = queueEngine.runProbe("click", [{ x: 1, y: 2 }]);
    release();

    expect(await second).toMatchObject({ result: null });
    expect(await first).toMatchObject({ result: { best: 0.5 } });
  });

  it("stops a running Probe on panic, ending its transcript as cancelled", async () => {
    hold();
    const pending = queueEngine.runProbe("scroll", [{ x: 0, y: 0 }, 1]);
    await flush();
    const [running] = queueEngine.adhoc();

    expect(queueEngine.cancelAdhoc()).toEqual([running!.itemId]);
    await expect(pending).rejects.toBeInstanceOf(OperationCancelledError);
    await flush();
    expect(transcript.at(-1)).toEqual(["end", running!.itemId, "cancelled"]);
  });
});
