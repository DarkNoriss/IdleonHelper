// What the Sushi Scripts keep and forgets around a Game restart (#457).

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
const { sushiCook, sushiSpice, sushiUpgrade } = await import("./sushi-scripts");
const { cookMemory, createCookMemory, forgetGame } = await import("./cook");
const { upgradeOverlay } = await import("./shop");

const remembered = () => ({
  cookTier: { tier: 4, at: 1 },
  fuel: { fuel: 9, at: 1 },
  knowledge: { bank: [] as never, at: 1 },
  combo: { combo: 50, at: 1 },
  pace: 0.98,
});

test("only the fuel clock's pace stays", () => {
  const memory = remembered();
  const overlay = createUpgradeOverlay();
  overlay.record(3, 7, 1);
  forgetGame({ memory, overlay });
  expect(memory as unknown).toEqual({ ...createCookMemory(), pace: 0.98 });
  expect(overlay.levels({ levels: [0, 0, 0, 5], receivedAt: 1 })).toEqual([
    0, 0, 0, 5,
  ]);
});

test.each([sushiCook, sushiSpice, sushiUpgrade])(
  "the Script forgets the app's own memory when it is told: $id",
  (script) => {
    Object.assign(cookMemory, remembered());
    upgradeOverlay.record(3, 7, 1);
    script.onGameRestarted?.();
    expect(cookMemory).toEqual({ ...createCookMemory(), pace: 0.98 });
    expect(upgradeOverlay.size()).toBe(0);
    cookMemory.pace = null;
  }
);
