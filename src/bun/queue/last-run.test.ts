// An Auto that ends without its Run being cut off (#753, ADR 0117).

import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { ScriptMap } from "../../types/scripts";
import type { Game } from "../game/game";
import { type GameAdapter, openGameRun } from "../game/game-run";
import { defineScript, isAutoMode } from "../scripts/define-script";
import { delay } from "../utils/cancellation-token";
import { createQueueEngine, type QueueEngine } from "./engine";
import { endWithLastRun } from "./last-run";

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

test("an item that is gone is not brought back", () => {
  start();
  expect(endWithLastRun(engine, "gone", ["last"])).toBe(false);
});
