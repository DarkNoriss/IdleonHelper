// The world map read on real Frames (#366, #394), black but for its title and
// tabs. They need the published backend (`bun run build:backend`) and are
// skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { GAME_MAPS } from "../../../shared/research/world-map";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../game/test-backend";
import { titleText } from "../_shared/game-text";
import { createFrameGame } from "../_shared/testing/frame-game";
import { readMapTitle, shownWorld } from "./teleport";
import { isWorldMapOpen } from "./world-map";

describe.skipIf(!hasBackend())("the open world map", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());

  test.each([
    ["world-map-current-w6.png", "current", "ChieftainStairway", 6],
    ["world-map-selected-w7.png", "selected", "ShimmerfinGrove", 7],
    ["world-map-selected-w4.png", "selected", "EnclaveofEyes", 4],
  ] as const)(
    "%s names its map and shows its tab",
    async (frame, kind, name, world) => {
      const game = createFrameGame(
        backend,
        join(import.meta.dir, "frames", frame)
      );
      expect(await readMapTitle(game)).toEqual({ kind, name });
      expect(await shownWorld({ game, worlds: 7 })).toBe(world);
      expect(await isWorldMapOpen(game)).toBe(true);
    }
  );

  test("a Frame without it has neither", async () => {
    const game = createFrameGame(
      backend,
      join(import.meta.dir, "../world7/research/frames/panel-29.png")
    );
    expect(await readMapTitle(game)).toBeNull();
    expect(await shownWorld({ game, worlds: 7 })).toBeNull();
    expect(await isWorldMapOpen(game)).toBe(false);
  });
});

describe("the names of the maps", () => {
  const onWorldMap = [...GAME_MAPS.values()].filter(({ point }) => point);

  test("can all be read", () => {
    const glyphs = new Set(
      titleText({ x: 0, y: 0, width: 1 }).glyphs.map(({ text }) => text)
    );
    const unread = onWorldMap.filter(({ name }) =>
      [...name].some((letter) => letter !== " " && !glyphs.has(letter))
    );
    expect(unread).toEqual([]);
  });

  test("each name one map", () => {
    expect(new Set(onWorldMap.map(({ name }) => name)).size).toBe(
      onWorldMap.length
    );
  });
});
