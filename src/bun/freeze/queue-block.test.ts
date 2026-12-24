// A Blocked Queue (#490): the Queue engine and the block together, with the
// look handed in, on the fake clock (ADR 0043).

import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { BlockedQueue, FreezeState } from "../../shared/freeze";
import type { ScriptMap } from "../../types/scripts";
import type { Game } from "../game/game";
import type { StillPicture } from "../game/game-control";
import { openGameRun } from "../game/game-run";
import { createQueueEngine } from "../queue/engine";
import { createFreezeBoard } from "../queue/freeze-board";
import type { ScriptDescriptor } from "../scripts/define-script";
import { delay } from "../utils/cancellation-token";
import type { BlockedLook } from "./blocked-look";
import { createQueueBlock } from "./queue-block";

const MIN = 60_000;
const START = 1_700_000_000_000;
const FROZEN = {
  kind: "frozen",
  since: START - 5 * MIN,
  canRestart: false,
} as const;

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

const picture: StillPicture = {
  frame: "a",
  since: 1,
  process: { id: 7, startedAt: 1 },
};
const IN_PLAY: BlockedLook = {
  inPlay: true,
  picture,
  character: "unknown",
};
const STILL: BlockedLook = { inPlay: false, because: "still", picture };

/** Runs until its Run is cancelled; starts over when it was cut off. */
const long = (id: string): ScriptDescriptor => ({
  id,
  name: id,
  recurring: false,
  startsOver: () => true,
  run: ({ token }) => delay(24 * 60 * MIN, token),
});

/** The Queue, its block and what they publish; `look` answers each look. */
const blockable = (look: () => Promise<BlockedLook>) => {
  const runs: string[] = [];
  const looksAt: number[] = [];
  const published: FreezeState[] = [];
  const board = createFreezeBoard((state) => published.push(state));
  const block = createQueueBlock({
    look: () => {
      looksAt.push(Date.now() - START);
      return look();
    },
    publish: board.setActivity,
    goOn: () => engine.goOn(),
  });
  const engine = createQueueEngine({
    openRun: (run, options) =>
      openGameRun(
        { create: () => ({}) as Game, cancel: () => {} },
        run,
        options
      ),
    openProbeRun: () => {
      throw new Error("no Probe here");
    },
    emit: () => {},
    addNotice: board.addNotice,
    isBlocked: block.isBlocked,
    transcript: { begin: () => {}, end: () => {} },
  });
  engine.registerScripts(
    ["frozen", "b", "c"].map(long).map((s) => ({
      ...s,
      run: (ctx) => {
        runs.push(s.id);
        return s.run(ctx);
      },
    }))
  );
  return {
    engine,
    block,
    runs,
    looksAt,
    published,
    activity: () => board.get().activity,
    enqueue: (id: string) => engine.enqueue(id as keyof ScriptMap, []).itemId,
    ids: () => engine.get().queue.map((i) => i.itemId),
  };
};

describe("a Blocked Queue", () => {
  const open: ReturnType<typeof blockable>[] = [];
  const queueWith = (look: () => Promise<BlockedLook>) => {
    const q = blockable(look);
    open.push(q);
    return q;
  };
  beforeEach(() => {
    jest.useFakeTimers({ now: START });
  });
  afterEach(() => {
    for (const { engine, block } of open.splice(0)) {
      engine.stopAll();
      block.end();
    }
    jest.useRealTimers();
  });

  test("starts no Run and loses no item; the cut-off one runs first when a character is in play", async () => {
    let answer: BlockedLook = STILL;
    const q = queueWith(async () => answer);
    const frozen = q.enqueue("frozen");
    await advance(5);
    const b = q.enqueue("b");

    q.block.block(FROZEN);
    const cut = q.engine.cutOff({ frozeAt: FROZEN.since });
    await advance(200);
    await cut;
    const c = q.enqueue("c");
    await advance(MIN);
    expect(q.runs).toEqual(["frozen"]);
    expect(q.ids()).toEqual([frozen, b, c]);
    expect(q.engine.get().queue.map((i) => i.status)).toEqual([
      "queued",
      "queued",
      "queued",
    ]);

    answer = IN_PLAY;
    await advance(2 * MIN);
    expect(q.runs).toEqual(["frozen", "frozen"]);
    expect(q.engine.get().runningItem?.itemId).toBe(frozen);
    expect(q.activity()).toBeNull();
  });

  test("looks after 1 min, then doubling to 10, with no end", async () => {
    const q = queueWith(async () => STILL);
    q.block.block(FROZEN);
    await advance(46 * MIN);
    expect(q.looksAt.map((ms) => ms / MIN)).toEqual([1, 3, 7, 15, 25, 35, 45]);
  });

  test("publishes the reason, the button and the next look; no time while it looks", async () => {
    const q = queueWith(async () => {
      await new Promise((r) => setTimeout(r, 1000));
      return STILL;
    });
    q.block.block(FROZEN);
    const blocked = {
      kind: "blocked",
      reason: FROZEN,
      buttons: ["look-now"],
      nextTryAt: null,
    } satisfies Partial<BlockedQueue>;
    expect(q.activity()).toEqual({ ...blocked, nextLookAt: START + MIN });
    await advance(MIN);
    expect(q.activity()).toEqual({ ...blocked, nextLookAt: null });
    await advance(1000);
    expect(q.activity()).toEqual({
      ...blocked,
      nextLookAt: START + 3 * MIN + 1000,
    });
    expect(q.published.at(-1)?.activity).toEqual(q.activity());
  });

  test("look now is the same look, sooner; the next one counts from it and is no later for it", async () => {
    let answer: BlockedLook = STILL;
    const q = queueWith(async () => answer);
    q.enqueue("b");
    q.block.block(FROZEN);
    await advance(MIN / 2);
    q.block.lookNow();
    await advance(MIN);
    expect(q.looksAt.map((ms) => ms / MIN)).toEqual([0.5, 1.5]);

    answer = IN_PLAY;
    q.block.lookNow();
    await advance(5);
    expect(q.runs).toEqual(["b"]);
    await advance(30 * MIN);
    expect(q.looksAt).toHaveLength(3);
  });

  test("look now during a look, or with nothing blocked, starts no second one", async () => {
    const q = queueWith(async () => {
      await new Promise((r) => setTimeout(r, 1000));
      return STILL;
    });
    q.block.lookNow();
    q.block.block(FROZEN);
    q.block.lookNow();
    await advance(500);
    q.block.lookNow();
    await advance(5000);
    expect(q.looksAt).toEqual([0]);
  });

  test("a look that throws counts as not in play and the looks go on", async () => {
    const q = queueWith(async () => {
      throw new Error("broken");
    });
    q.block.block(FROZEN);
    await advance(3 * MIN);
    expect(q.looksAt).toHaveLength(2);
    expect(q.activity()).not.toBeNull();
  });

  test("× and clear all work; an emptied Queue stays blocked and a new item waits", async () => {
    const q = queueWith(async () => STILL);
    q.block.block(FROZEN);
    const a = q.enqueue("frozen");
    const b = q.enqueue("b");
    q.enqueue("c");
    q.engine.remove(a);
    expect(q.ids()[0]).toBe(b);
    q.engine.clear();
    expect(q.ids()).toEqual([]);
    q.enqueue("c");
    await advance(MIN);
    expect(q.runs).toEqual([]);
    expect(q.block.isBlocked()).toBe(true);
  });

  test("a paused Queue stays paused when the block ends", async () => {
    const q = queueWith(async () => IN_PLAY);
    q.enqueue("b");
    q.engine.pause();
    q.block.block(FROZEN);
    await advance(2 * MIN);
    expect(q.block.isBlocked()).toBe(false);
    expect(q.runs).toEqual([]);
    q.engine.resume();
    await advance(5);
    expect(q.runs).toEqual(["b"]);
  });

  test("resume does not lift the block", async () => {
    const q = queueWith(async () => STILL);
    q.enqueue("b");
    q.engine.pause();
    q.block.block(FROZEN);
    q.engine.resume();
    await advance(30 * MIN);
    expect(q.runs).toEqual([]);
  });

  test("another character that leaves again: the reason before it counts, with its planned try", async () => {
    let answer: BlockedLook = {
      inPlay: false,
      because: "other-character",
      picture,
    };
    const q = queueWith(async () => answer);
    const failed = {
      kind: "step-failed",
      step: "starting",
      because: "no-window",
    } as const;
    const gone: BlockedLook[] = [
      { inPlay: false, because: "main-menu", picture },
      { inPlay: false, because: "no-look", error: "no window" },
    ];
    for (const nobody of gone) {
      const nextTryAt = Date.now() + 60 * MIN;
      q.block.block(failed, null, nextTryAt);
      for (const _ of [1, 2]) {
        answer = { inPlay: false, because: "other-character", picture };
        q.block.lookNow();
        await advance(5);
        q.block.lookNow();
        await advance(5);
        expect(q.activity()).toMatchObject({
          reason: { kind: "other-character" },
          nextTryAt: null,
        });
        answer = nobody;
        q.block.lookNow();
        await advance(5);
        expect(q.activity()).toMatchObject({ reason: failed, nextTryAt });
      }
    }
  });

  test("a new reason starts the looks anew and drops the look under way", async () => {
    const answers: ((look: BlockedLook) => void)[] = [];
    const q = queueWith(() => new Promise((resolve) => answers.push(resolve)));
    q.block.block(FROZEN);
    await advance(MIN);
    q.block.block({ kind: "no-proof", because: "local-save" });
    answers[0]!(IN_PLAY);
    await advance(5);
    expect(q.activity()).toMatchObject({
      reason: { kind: "no-proof", because: "local-save" },
    });
    await advance(MIN);
    expect(q.looksAt).toHaveLength(2);
  });
});
