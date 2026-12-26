// An Auto that ends without its Run being cut off (#753, ADR 0117).

import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { ScriptMap } from "../../types/scripts";
import type { Game } from "../game/game";
import { type GameAdapter, openGameRun } from "../game/game-run";
import { defineScript, isAutoMode } from "../scripts/define-script";
import { delay } from "../utils/cancellation-token";
import { createQueueEngine, type QueueEngine } from "./engine";
import { clearQueue, endWithLastRun, updateItemArgs } from "./last-run";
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
const SCRIPT = "station" as keyof ScriptMap;

let engine: QueueEngine;
beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  engine.stopAll();
  jest.useRealTimers();
});

/** `auto` works for 10 ms and comes back in an hour; any other mode ends. */
const start = () => {
  const runs: string[] = [];
  engine = createQueueEngine({
    openRun: (run, options) => openGameRun(silent, run, options),
    openProbeRun: () => {
      throw new Error("no Probes in this test");
    },
    emit: () => {},
    addNotice: () => {},
    isBlocked: () => false,
    transcript: { begin: () => {}, end: () => {} },
  });
  engine.registerScripts([
    defineScript<unknown[], unknown>({
      id: SCRIPT,
      name: SCRIPT,
      isAuto: isAutoMode,
      run: async ({ token, args: [mode] }) => {
        runs.push(`${mode} starts`);
        await delay(10, token);
        runs.push(`${mode} ends`);
        return mode === "auto" ? { nextRunAt: Date.now() + HOUR } : undefined;
      },
    }),
  ]);
  return { runs, itemId: engine.enqueue(SCRIPT, ["auto"]).itemId };
};

test("the Run in progress plays to its end, the last one comes right after it, and the item is out", async () => {
  const { runs, itemId } = start();
  await advance(5);
  expect(endWithLastRun(engine, itemId, ["last"])).toBe(true);
  await advance(20);
  expect(runs).toEqual([
    "auto starts",
    "auto ends",
    "last starts",
    "last ends",
  ]);
  expect(engine.get().queue).toEqual([]);
  await advance(HOUR);
  expect(runs).toHaveLength(4);
});

test("between two Runs the last one comes at once", async () => {
  const { runs, itemId } = start();
  await advance(20);
  endWithLastRun(engine, itemId, ["last"]);
  await advance(20);
  expect(runs.slice(2)).toEqual(["last starts", "last ends"]);
  expect(engine.get().queue).toEqual([]);
});

test("asked twice it is still one last Run", async () => {
  const { runs, itemId } = start();
  await advance(5);
  endWithLastRun(engine, itemId, ["last"]);
  endWithLastRun(engine, itemId, ["last"]);
  await advance(50);
  expect(runs).toHaveLength(4);
});

test("who asked for a Run that has not started hears that it was removed, and the last one still comes", async () => {
  const { runs, itemId } = start();
  await advance(5);
  const heard: RunEnd[] = [];
  engine.runNext(itemId, { onEnded: (end) => void heard.push(end) });
  endWithLastRun(engine, itemId, ["last"]);
  expect(heard).toEqual([{ how: "removed" }]);
  await advance(50);
  expect(runs.slice(2)).toEqual(["last starts", "last ends"]);
  expect(heard).toHaveLength(1);
});

test("who asked for the Run in progress hears how that one ends", async () => {
  const { itemId } = start();
  await advance(20);
  const heard: RunEnd[] = [];
  engine.runNext(itemId, { onEnded: (end) => void heard.push(end) });
  await advance(5);
  endWithLastRun(engine, itemId, ["last"]);
  expect(heard).toEqual([]);
  await advance(50);
  expect(heard).toEqual([
    { how: "completed", result: { nextRunAt: expect.any(Number) } },
  ]);
});

test("an item that is no Auto stays as it is", async () => {
  const { runs } = start();
  await advance(5);
  const { itemId } = engine.enqueue(SCRIPT, ["merge"]);
  expect(endWithLastRun(engine, itemId, ["last"])).toBe(false);
  expect(engine.get().queue.map(({ args }) => args)).toEqual([
    ["auto"],
    ["merge"],
  ]);
  await advance(50);
  expect(runs.slice(2)).toEqual(["merge starts", "merge ends"]);
});

test("an item that is gone is not brought back", () => {
  start();
  expect(endWithLastRun(engine, "gone", ["last"])).toBe(false);
});

test("settings that a page sends late do not make it an Auto again", async () => {
  const { runs, itemId } = start();
  const settings = ["auto", { reserveHours: 2 }];
  expect(updateItemArgs(engine, itemId, settings)).toBe(true);
  expect(engine.get().queue[0]!.args).toEqual(settings);
  await advance(5);
  endWithLastRun(engine, itemId, ["last"]);
  expect(updateItemArgs(engine, itemId, settings)).toBe(false);
  expect(engine.get().queue[0]!.args).toEqual(["last"]);
  await advance(50);
  expect(runs.slice(2)).toEqual(["last starts", "last ends"]);
  expect(engine.get().queue).toEqual([]);
});

test("after a clear of the Queue during the Run the last one still comes right after it", async () => {
  const { runs, itemId } = start();
  await advance(5);
  endWithLastRun(engine, itemId, ["last"]);
  clearQueue(engine);
  await advance(50);
  expect(runs.slice(2)).toEqual(["last starts", "last ends"]);
  expect(engine.get().queue).toEqual([]);
});

test("a clear of the Queue asks nothing of an Auto that is not to end", async () => {
  const { runs } = start();
  await advance(5);
  clearQueue(engine);
  await advance(50);
  expect(runs).toEqual(["auto starts", "auto ends"]);
});
