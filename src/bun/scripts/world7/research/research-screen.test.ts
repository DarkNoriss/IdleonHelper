// The Research screen read on real Frames (#365), black but for what is read.
// They need the published backend (`bun run build:backend`) and are skipped
// without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { type Game, perTarget, type Target } from "../../../game/game";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import {
  findDesk,
  isResearchOpen,
  readLevel,
  readLine,
  readPoints,
} from "./research-screen";

describe.skipIf(!hasBackend())("the Research screen", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());

  const on = (frame: string) =>
    createFrameGame(backend, join(import.meta.dir, `frames/${frame}.png`));
  const value = async (frame: string, line: Parameters<typeof readLine>[1]) =>
    (await readLine(on(frame), line)).value;

  test.each([
    ["research-total", "total", 13_305_367],
    ["research-one-lens-off", "total", 12_262_061],
    ["research-panel-monocles", "research", 0],
    ["research-panel-monocles", "insight", 14_914],
    ["research-panel-glass", "research", 8474],
    ["research-panel-glass", "insight", 0],
  ] as const)("%s says %s %d", async (frame, line, expected) => {
    expect(await value(frame, line)).toBe(expected);
  });

  test.each([
    ["research-panel-glass", "total"],
    ["research-total", "research"],
    ["research-total", "insight"],
    ["research-panel-not-found", "research"],
    ["desk-in-view", "total"],
  ] as const)("%s has no %s line", async (frame, line) => {
    expect(await value(frame, line)).toBeNull();
  });

  test("has the Research level and the points left", async () => {
    expect(await readLevel(on("research-total"))).toBe(68);
    expect(await readPoints(on("research-total"))).toBe(11);
    expect(await readLevel(on("desk-in-view"))).toBeNull();
    expect(await readPoints(on("desk-in-view"))).toBeNull();
  });

  test("is told from the town by its EXIT", async () => {
    expect(await isResearchOpen(on("research-total"))).toBe(true);
    expect(await isResearchOpen(on("desk-in-view"))).toBe(false);
  });

  test("the desk is found in full and with the character on its right half", async () => {
    expect(await findDesk(on("desk-in-view"))).toEqual({ x: 235, y: 160 });
    expect(await findDesk(on("desk-half-hidden"))).toEqual({ x: 493, y: 260 });
    expect(await findDesk(on("research-total"))).toBeNull();
  });
});

test("the desk is not found under the open Research screen", async () => {
  // The screen lies over it, and the click would be one on a Grid square.
  const found = [{ point: { x: 204, y: 130 }, score: 1 }];
  const seeing = (...names: string[]): Parameters<typeof findDesk>[0] => ({
    look: (async (target: Target) =>
      perTarget(target, ({ image }) =>
        names.some((name) => image.endsWith(name)) ? found : []
      )) as Game["look"],
  });
  expect(await findDesk(seeing("desk_left"))).toEqual({ x: 235, y: 160 });
  expect(await findDesk(seeing("desk_left", "exit"))).toBeNull();
});
