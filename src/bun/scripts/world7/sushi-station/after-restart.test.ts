// What Auto keeps and forgets around a Game restart (#457).

import { afterAll, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";

const userData = mkdtempSync(join(tmpdir(), "sushi-restart-"));
afterAll(() => rmSync(userData, { recursive: true, force: true }));

mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));
const { default: sushi } = await import("./sushi-script");
const { sushiSessions } = await import("./app-sessions");
const { autoMemory, createAutoMemory, forgetGame } = await import("./auto");
const { frozenState } = await import("./frozen");
const { upgradeOverlay } = await import("./sushi-modes");

const remembered = () => ({
  cookTier: { tier: 4, at: 1 },
  fuel: { fuel: 9, at: 1 },
  knowledge: { bank: [] as never, at: 1 },
  combo: { combo: 50, at: 1 },
  bucks: { bucks: 1e9, at: 1 },
  shopGate: {} as never,
  pace: 0.98,
});

test("only the fuel clock's pace stays", () => {
  const memory = remembered();
  const overlay = createUpgradeOverlay();
  overlay.record(3, 7, 1);
  const frozen = { waitMinutes: 4 };
  forgetGame({ memory, overlay, frozen });
  expect(memory as unknown).toEqual({ ...createAutoMemory(), pace: 0.98 });
  expect(overlay.levels({ levels: [0, 0, 0, 5], receivedAt: 1 })).toEqual([
    0, 0, 0, 5,
  ]);
  expect(frozen.waitMinutes).toBeNull();
});

test("the Script forgets the app's own memory when it is told", () => {
  Object.assign(autoMemory, remembered());
  upgradeOverlay.record(3, 7, 1);
  frozenState.waitMinutes = 2;
  sushi.onGameRestarted?.();
  expect(autoMemory).toEqual({ ...createAutoMemory(), pace: 0.98 });
  expect(upgradeOverlay.size()).toBe(0);
  expect(frozenState.waitMinutes).toBeNull();
  autoMemory.pace = null;
});

test("a Cycle leaves its summary only when its Run counts", () => {
  const summary = { start: 1, end: 2 };
  sushi.onCompleted?.({ nextRunAt: 3, summary }, { itemId: "item-1" });
  sushi.onCompleted?.(undefined, { itemId: "item-2" });
  expect(sushiSessions().read("item-1")).toEqual([summary] as never);
  expect(sushiSessions().read("item-2")).toEqual([]);
});
