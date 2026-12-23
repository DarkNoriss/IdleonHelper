// The Research grid's panel read on real Frames (#365), black but for what is
// read. They need the published backend (`bun run build:backend`) and are
// skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { SQUARES } from "../../../../shared/research/tables";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { headingText } from "../../_shared/game-text";
import { createFrameGame } from "../../_shared/testing/frame-game";
import { nameOnScreen, readSquare, squarePoint } from "./grid-screen";
import { readLevel, readPoints } from "./research-screen";

describe.skipIf(!hasBackend())("the selected Grid square", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());

  const on = (frame: string) =>
    createFrameGame(backend, join(import.meta.dir, `frames/${frame}.png`));

  test.each([
    ["square-level-0", 188, 0, 2],
    ["square-partial", 169, 1, 2],
    ["square-maxed", 110, 2, 2],
  ] as const)(
    "%s reads as square %d at %d of %d",
    async (frame, square, level, maxLevel) => {
      expect((await readSquare(on(frame))).selected).toEqual({
        name: nameOnScreen(square)!,
        level,
        maxLevel,
      });
      expect(SQUARES.get(square)!.maxLevel).toBe(maxLevel);
    }
  );

  test("hides the points left, and with none selected there is no square", async () => {
    expect(await readPoints(on("square-partial"))).toBeNull();
    expect(await readLevel(on("square-partial"))).toBe(68);
    expect((await readSquare(on("research-total"))).selected).toBeNull();
    expect((await readSquare(on("desk-in-view"))).selected).toBeNull();
  });
});

describe("the names of the Grid squares", () => {
  const names = [...SQUARES.keys()].map((square) => nameOnScreen(square)!);

  test("tell every square from the others", () => {
    expect(new Set(names).size).toBe(SQUARES.size);
  });

  test("have a glyph for every character", () => {
    const { glyphs } = headingText({ x: 0, y: 0, width: 0 });
    const known = new Set(glyphs.map(({ text }) => text));
    expect([...names.join("")].filter((char) => !known.has(char))).toEqual([]);
    const assets = join(import.meta.dir, "../../../../../resources/assets");
    for (const { image } of glyphs) {
      expect(existsSync(join(assets, `${image}.png`))).toBe(true);
    }
  });
});

test("a square's point is its middle on the Frame", () => {
  expect(squarePoint(169)).toEqual({ x: 299, y: 310 });
  expect(squarePoint(188)).toEqual({ x: 269, y: 340 });
  expect(squarePoint(110)).toEqual({ x: 329, y: 220 });
});
