// The Queue when the game froze under a Run (#457, #487): the item starts
// over or ends with a notice, by its Script.

import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ScriptMap } from "../../types/scripts";
import type { Game } from "../game/game";
import { type GameAdapter, openGameRun } from "../game/game-run";
import { isCancellation } from "../game/protocol";
import { loadRecording } from "../game/recording";
import { createReplayAdapter } from "../game/replay-game";
import type { ScriptContext, ScriptDescriptor } from "../scripts/define-script";
import { delay, OperationCancelledError } from "../utils/cancellation-token";
import { AdhocRefusedError, createQueueEngine } from "./engine";
import { createFreezeBoard } from "./freeze-board";

const FROZE_AT = 1_700_000_000_000;

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const script = (
  id: string,
  run: ScriptDescriptor["run"],
  extra: Partial<ScriptDescriptor> = {}
): ScriptDescriptor => ({ id, name: id, recurring: false, run, ...extra });

const startsOver = { startsOver: () => true };

/** Runs until its Run is cancelled. */
const untilCut = ({ token }: ScriptContext<unknown[]>) => delay(60_000, token);

/** Waits for the cut, then ends as `end` says instead of as a cancellation. */
const afterCut = async (
  ctx: ScriptContext<unknown[]>,
  end: () => unknown
): Promise<unknown> => {
  await untilCut(ctx).catch(() => {});
  return end();
};

const silent: GameAdapter = { create: () => ({}) as Game, cancel: () => {} };

/** A Queue on a fake Game that lists each Run and each transcript's lines. */
const fakeQueue = (
  scripts: ScriptDescriptor[],
  adapter: GameAdapter = silent
) => {
  const runs: string[] = [];
  const transcript: string[][] = [];
  const board = createFreezeBoard(() => {});
  const engine = createQueueEngine({
    openRun: (run, options) => openGameRun(adapter, run, options),
    openProbeRun: () => {
      const run = openGameRun(adapter);
      const probe = {
        look: () => delay(60_000, run.token),
        snapshot: async () => ({ path: "/frames/a.png" }),
        click: async () => {},
      };
      return { ...run, probe } as unknown as ReturnType<
        Parameters<typeof createQueueEngine>[0]["openProbeRun"]
      >;
    },
    emit: () => {},
    addNotice: board.addNotice,
    isBlocked: () => false,
    transcript: {
      begin: (ctx) => transcript.push(["start", ctx.runId]),
      end: (ctx, outcome) => transcript.push([outcome, ctx.runId]),
    },
  });
  engine.registerScripts(
    scripts.map((s) => ({
      ...s,
      run: (ctx) => {
        runs.push(s.id);
        return s.run(ctx);
      },
    }))
  );
  const enqueue = (id: string, args: unknown[] = [], recordTo?: string) =>
    engine.enqueue(
      id as keyof ScriptMap,
      args,
      recordTo === undefined ? {} : { recordTo }
    ).itemId;
  const cutOff = async (adhoc = false, isLast = false) => {
    const ended = engine.cutOff({ frozeAt: FROZE_AT, adhoc, isLast });
    await advance(200);
    await ended;
  };
  const ids = () => engine.get().queue.map((i) => i.itemId);
  const notices = () => board.get().notices;
  return {
    engine,
    runs,
    transcript,
    enqueue,
    cutOff,
    ids,
    notices,
  };
};

describe("a Run cut off because the game froze", () => {
  let engines: ReturnType<typeof fakeQueue>[] = [];
  const queueOf = (...args: Parameters<typeof fakeQueue>) => {
    const q = fakeQueue(...args);
    engines.push(q);
    return q;
  };
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    for (const { engine } of engines) {
      engine.stopAll();
    }
    engines = [];
    jest.useRealTimers();
  });

  test("starts over first in line: same item, same transcript, the others in their order", async () => {
    const q = queueOf([
      script("frozen", untilCut, startsOver),
      script("b", untilCut),
      script("c", untilCut),
    ]);
    const item = q.enqueue("frozen");
    await advance(5);
    const b = q.enqueue("b");
    const c = q.enqueue("c");

    await q.cutOff();

    expect(q.runs).toEqual(["frozen", "frozen"]);
    expect(q.ids()).toEqual([item, b, c]);
    expect(q.engine.get().runningItem?.itemId).toBe(item);
    expect(q.transcript).toEqual([
      ["start", item],
      ["cancelled", item],
      ["start", item],
    ]);
    expect(q.notices()).toEqual([]);
  });

  test("an item that came back by itself starts over first too, with the newest settings", async () => {
    const seen: unknown[] = [];
    const q = queueOf([
      script(
        "auto",
        async (ctx) => {
          seen.push(ctx.args[0]);
          return seen.length === 1
            ? { nextRunAt: Date.now() + 10 }
            : untilCut(ctx);
        },
        startsOver
      ),
      script("other", untilCut),
    ]);
    const auto = q.enqueue("auto", ["old"]);
    await advance(50);
    const other = q.enqueue("other");
    q.engine.updateArgs(auto, ["new"]);

    await q.cutOff();

    expect(seen).toEqual(["old", "old", "new"]);
    expect(q.ids()).toEqual([auto, other]);
  });

  test("goes behind nothing, also when an item before it was removed meanwhile", async () => {
    const q = queueOf([
      script("later", async () => ({ nextRunAt: Date.now() + 60_000 })),
      script("frozen", untilCut, startsOver),
    ]);
    const later = q.enqueue("later");
    await advance(5);
    const item = q.enqueue("frozen");
    await advance(5);
    expect(q.ids()).toEqual([later, item]);
    q.engine.remove(later);

    await q.cutOff();

    expect(q.ids()).toEqual([item]);
    expect(q.runs).toEqual(["later", "frozen", "frozen"]);
  });

  const ENDS: [string, () => unknown][] = [
    [
      "throws an error of its own",
      () => {
        throw new Error("the panel is not open");
      },
    ],
    ["returns as if done", () => undefined],
    ["asks to come back", () => ({ nextRunAt: Date.now() + 60_000 })],
  ];

  test.each(ENDS)("a Script that %s is still cut off", async (_, end) => {
    const q = queueOf([
      script("again", (ctx) => afterCut(ctx, end), startsOver),
      script("once", (ctx) => afterCut(ctx, end)),
    ]);
    const once = q.enqueue("once");
    await advance(5);
    const again = q.enqueue("again");
    await q.cutOff();
    expect(q.notices()).toMatchObject([{ scriptName: "once" }]);
    expect(q.transcript).toContainEqual(["cancelled", once]);

    await q.cutOff();
    expect(q.ids()).toEqual([again]);
    expect(q.runs).toEqual(["once", "again", "again"]);
    expect(q.engine.get().queue[0]?.lastError).toBeUndefined();
  });

  test("a Script that says nothing ends, with a notice, and the next item runs", async () => {
    const q = queueOf([
      script("traps", untilCut, {
        recurring: true,
        intervalFromArgs: () => 10,
        cutOffNote: "Some characters may have no trap now.",
      }),
      script("other", untilCut),
    ]);
    q.enqueue("traps");
    await advance(5);
    const other = q.enqueue("other");

    await q.cutOff();

    expect(q.ids()).toEqual([other]);
    expect(q.runs).toEqual(["traps", "other"]);
    expect(q.notices()).toEqual([
      {
        id: expect.any(String),
        kind: "ended",
        scriptName: "traps",
        frozeAt: FROZE_AT,
        note: "Some characters may have no trap now.",
      },
    ]);
  });

  test("exit cleanups are skipped, also the ones left when the cut comes during a cleanup", async () => {
    const cleaned: string[] = [];
    const registers = ({ onExit }: ScriptContext<unknown[]>) => {
      onExit(async () => {
        cleaned.push("first");
        await sleep(50);
      });
      onExit(async () => {
        cleaned.push("second");
      });
    };
    const q = queueOf(
      [
        script("move", async (ctx) => {
          registers(ctx);
          await untilCut(ctx);
        }),
        script("done", async (ctx) => registers(ctx)),
      ],
      { ...silent, cleanup: () => ({}) as Game }
    );
    q.enqueue("move");
    await advance(5);
    await q.cutOff();
    expect(cleaned).toEqual([]);

    q.enqueue("done");
    await advance(5);
    await q.cutOff();
    expect(cleaned).toEqual(["first"]);
    expect(q.notices()).toHaveLength(2);
  });

  test.each(["before", "after"])(
    "a player's stop %s the cut removes the item, with no notice",
    async (when) => {
      const q = queueOf([
        script("frozen", untilCut, startsOver),
        script("once", untilCut),
      ]);
      for (const id of ["frozen", "once"]) {
        const item = q.enqueue(id);
        await advance(5);
        if (when === "before") {
          q.engine.remove(item);
        }
        const ended = q.engine.cutOff({ frozeAt: FROZE_AT });
        if (when === "after") {
          q.engine.remove(item);
        }
        await advance(200);
        await ended;
      }
      expect(q.ids()).toEqual([]);
      expect(q.runs).toEqual(["frozen", "once"]);
      expect(q.notices()).toEqual([]);
    }
  );

  test("while paused the item waits for the resume", async () => {
    const q = queueOf([script("frozen", untilCut, startsOver)]);
    const item = q.enqueue("frozen");
    await advance(5);
    const ended = q.engine.cutOff({ frozeAt: FROZE_AT });
    q.engine.pause();
    await advance(200);
    await ended;
    expect(q.runs).toEqual(["frozen"]);
    expect(q.ids()).toEqual([item]);

    q.engine.resume();
    await advance(5);
    expect(q.runs).toEqual(["frozen", "frozen"]);
  });

  test("the Script clears what it published once the Run has ended, by its args", async () => {
    const log: unknown[] = [];
    const q = queueOf([
      script("auto", (ctx) => afterCut(ctx, () => log.push("ended")), {
        onCutOff: (args) => log.push(args),
      }),
    ]);
    q.enqueue("auto", ["auto"]);
    await advance(5);
    await q.cutOff();
    expect(log).toEqual(["ended", ["auto"]]);
  });

  test("the Script hears whether its item starts over", async () => {
    const heard: unknown[] = [];
    const onCutOff: ScriptDescriptor["onCutOff"] = (_args, run) =>
      heard.push(run);
    const q = queueOf([
      script("again", untilCut, { ...startsOver, onCutOff }),
      script("ends", untilCut, { onCutOff }),
    ]);
    const again = q.enqueue("again");
    await advance(5);
    const cut = q.engine.cutOff({ frozeAt: FROZE_AT });
    q.engine.remove(again);
    await advance(200);
    await cut;
    const second = q.enqueue("again");
    await advance(5);
    await q.cutOff();
    q.engine.remove(second);
    await advance(200);
    const ends = q.enqueue("ends");
    await advance(5);
    await q.cutOff();
    const adhoc = q.engine.runAdhoc("again" as keyof ScriptMap, []).itemId;
    await advance(5);
    await q.cutOff(true);
    expect(heard).toEqual([
      { itemId: again, startsOver: false },
      { itemId: second, startsOver: true },
      { itemId: ends, startsOver: false },
      { itemId: adhoc, startsOver: false },
    ]);
  });

  test("starts over last in line when the game keeps freezing", async () => {
    const q = queueOf([
      script("frozen", untilCut, startsOver),
      script("next", untilCut),
    ]);
    const frozen = q.enqueue("frozen");
    const next = q.enqueue("next");
    await advance(5);
    await q.cutOff(false, true);
    expect(q.ids()).toEqual([next, frozen]);
    expect(q.runs).toEqual(["frozen", "next"]);
  });

  test("a result is kept only when the Run was not cut off, though it returned", async () => {
    const kept: unknown[] = [];
    const onCompleted: ScriptDescriptor["onCompleted"] = (result, run) =>
      kept.push([result, run.itemId]);
    const q = queueOf([
      script("cut", (ctx) => afterCut(ctx, () => "cut"), { onCompleted }),
      script("whole", async () => "whole", { onCompleted }),
    ]);
    q.enqueue("cut");
    await advance(5);
    await q.cutOff();
    expect(kept).toEqual([]);
    const whole = q.enqueue("whole");
    await advance(5);
    expect(kept).toEqual([["whole", whole]]);
  });

  describe("when the game is back", () => {
    const process = { id: 2, startedAt: 0 };
    const listening = (heard: string[], id: string) => ({
      onGameRestarted: () => heard.push(`${id} forgets`),
      onCharacterBack: (who: string) => heard.push(`${id} ${who}`),
    });

    test.each([
      [{ process, isRestarted: true, character: "same" }, true, "same"],
      [{ process, isRestarted: false, character: "other" }, false, "other"],
      [{ process, isRestarted: null, character: "same" }, true, "same"],
      [null, true, "unknown"],
    ] as const)("%p: every Script is told", async (back, forgets, who) => {
      const heard: string[] = [];
      const q = queueOf([
        script("a", untilCut, listening(heard, "a")),
        script("silent", untilCut),
        script("b", untilCut, listening(heard, "b")),
      ]);
      q.engine.gameIsBack(back);
      expect(heard).toEqual(
        ["a", "b"].flatMap((id) =>
          forgets ? [`${id} forgets`, `${id} ${who}`] : [`${id} ${who}`]
        )
      );
    });

    test("a Run still ending is waited for, and the next one comes after", async () => {
      const heard: string[] = [];
      let runs = 0;
      const q = queueOf([
        script(
          "auto",
          async (ctx) => {
            heard.push(`run ${++runs}`);
            await untilCut(ctx).catch(() => {});
            await sleep(100);
            heard.push("writes down the old game");
          },
          { ...startsOver, ...listening(heard, "auto") }
        ),
      ]);
      q.enqueue("auto");
      await advance(5);
      const cut = q.engine.cutOff({ frozeAt: FROZE_AT });
      q.engine.gameIsBack({ process, isRestarted: true, character: "same" });
      q.engine.goOn();
      await advance(200);
      await cut;
      expect(heard).toEqual([
        "run 1",
        "writes down the old game",
        "auto forgets",
        "auto same",
        "run 2",
      ]);
    });

    test("a Script that throws keeps no other from being told", () => {
      const heard: string[] = [];
      const q = queueOf([
        script("bad", untilCut, {
          onGameRestarted: () => {
            throw new Error("no");
          },
        }),
        script("good", untilCut, listening(heard, "good")),
      ]);
      q.engine.gameIsBack(null);
      expect(heard).toEqual(["good forgets", "good unknown"]);
    });
  });

  test("ad-hoc Runs are left alone unless asked, then cut off with no cleanup and refused until allowed", async () => {
    const cleaned: string[] = [];
    const q = queueOf(
      [
        script("bench", async (ctx) => {
          ctx.onExit(async () => {
            cleaned.push("bench");
          });
          await untilCut(ctx);
        }),
      ],
      { ...silent, cleanup: () => ({}) as Game }
    );
    const bench = "bench" as keyof ScriptMap;
    const { itemId } = q.engine.runAdhoc(bench, []);
    const probe = q.engine.runProbe("look", []).catch((e: unknown) => e);
    await advance(5);

    await q.cutOff();
    expect(q.engine.adhoc()).toHaveLength(2);

    await q.cutOff(true);
    expect(q.engine.adhoc()).toEqual([]);
    expect(isCancellation(await probe)).toBe(true);
    expect(cleaned).toEqual([]);
    expect(q.transcript).toContainEqual(["cancelled", itemId]);
    expect(q.notices()).toEqual([]);

    expect(() => q.engine.runAdhoc(bench, [])).toThrow(AdhocRefusedError);
    expect(q.engine.runProbe("click", [])).rejects.toBeInstanceOf(
      AdhocRefusedError
    );
    expect(await q.engine.runProbe("snapshot", [])).toMatchObject({
      result: { path: "/frames/a.png" },
    });

    q.engine.allowAdhoc();
    expect(await q.engine.runProbe("click", [])).toHaveProperty("runId");
    q.engine.remove(q.engine.runAdhoc(bench, []).itemId);
    await advance(200);
  });
});

test("a recorded Run that is cut off keeps its Recording up to the cut; the Run that starts over is not recorded", async () => {
  const folder = mkdtempSync(join(tmpdir(), "cut-off-"));
  try {
    const PANEL = { image: "ui/panel" };
    const NEXT = { image: "ui/next" };
    /** What the Script did, up to where it got. */
    const plays = async (game: Game, did: string[]): Promise<void> => {
      await game.key(1);
      did.push("key");
      did.push(`panel ${(await game.look(PANEL)).length}`);
      await game.click({ x: 3, y: 4 });
      did.push("click");
      did.push(`next ${(await game.look(NEXT)).length}`);
    };
    const reachedCut = Promise.withResolvers<void>();
    const secondDone = Promise.withResolvers<void>();
    let runs = 0;
    // The first Run's last look gets no answer: the game froze.
    const adapter: GameAdapter = {
      create: ({ token }) =>
        ({
          key: async () => {},
          click: async () => {},
          look: ({ image }: { image: string }) => {
            if (image === PANEL.image || runs > 1) {
              return Promise.resolve([]);
            }
            reachedCut.resolve();
            return new Promise((_, reject) =>
              token.onCancel(() => reject(new OperationCancelledError()))
            );
          },
        }) as unknown as Game,
      cancel: () => {},
    };
    const q = fakeQueue(
      [
        script(
          "recorded",
          async ({ game }) => {
            runs += 1;
            await plays(game, []);
            secondDone.resolve();
          },
          startsOver
        ),
      ],
      adapter
    );
    q.enqueue("recorded", [], folder);
    await reachedCut.promise;
    await q.engine.cutOff({ frozeAt: FROZE_AT });
    await secondDone.promise;

    const recording = await loadRecording(folder);
    expect(recording.steps.map((s) => s.input)).toEqual([
      { op: "key", key: 1 },
      { op: "click", point: { x: 3, y: 4 } },
    ]);
    const did: string[] = [];
    const replay = openGameRun(createReplayAdapter(recording));
    await expect(plays(replay.game, did)).rejects.toThrow("no recorded look");
    expect(did).toEqual(["key", "panel 0", "click"]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
