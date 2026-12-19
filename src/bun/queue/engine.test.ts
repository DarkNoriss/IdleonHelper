import { describe, expect, test } from "bun:test";
import type { QueueSnapshot, ScriptMap } from "../../types/scripts";
import type { Game } from "../game/game";
import { openGameRun } from "../game/game-run";
import type { ScriptDescriptor } from "../scripts/define-script";
import { createQueueEngine } from "./engine";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A Queue on a fake Game, with the transcript starts it wrote. */
const fakeQueue = () => {
  const runs: string[] = [];
  const transcriptStarts: string[] = [];
  let last: QueueSnapshot | null = null;
  const engine = createQueueEngine({
    openRun: (run, options) =>
      openGameRun(
        { create: () => ({}) as Game, cancel: () => {} },
        run,
        options
      ),
    emit: (snapshot) => {
      last = snapshot;
    },
    transcript: {
      begin: (ctx) => transcriptStarts.push(ctx.runId),
      end: () => {},
    },
  });
  const script = (
    id: string,
    run: ScriptDescriptor["run"],
    extra: Partial<ScriptDescriptor> = {}
  ): ScriptDescriptor => ({
    id,
    name: id,
    recurring: false,
    run,
    ...extra,
  });
  const enqueue = (id: string) =>
    engine.enqueue(id as keyof ScriptMap, []).itemId;
  return {
    engine,
    runs,
    transcriptStarts,
    script,
    enqueue,
    snapshot: () => last,
  };
};

describe("queue engine", () => {
  test("a Run that returns a next-run time puts the same Queue item back at that time", async () => {
    const q = fakeQueue();
    let calls = 0;
    q.engine.registerScripts([
      q.script("cycle", async () => {
        calls += 1;
        q.runs.push(`cycle#${calls}`);
        return calls < 3 ? { nextRunAt: Date.now() + 40 } : undefined;
      }),
    ]);

    const itemId = q.enqueue("cycle");
    await sleep(10);
    expect(q.runs).toEqual(["cycle#1"]);
    const waiting = q.engine.get().queue;
    expect(waiting.map((i) => [i.itemId, i.status])).toEqual([
      [itemId, "queued"],
    ]);
    expect(waiting[0]!.nextRunAt).toBeGreaterThan(Date.now());

    await sleep(120);
    expect(q.runs).toEqual(["cycle#1", "cycle#2", "cycle#3"]);
    expect(q.transcriptStarts).toEqual([itemId, itemId, itemId]);
    expect(q.engine.get().queue).toEqual([]);
  });
});
