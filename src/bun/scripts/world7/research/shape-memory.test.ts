import { expect, test } from "bun:test";
import {
  MULTIPLIER,
  RESEARCH,
} from "../../../../shared/research/testing/known-account";
import type { ResearchAdditive } from "../../../../types/scripts";
import { SAVE_TRAVEL_MS } from "../../_shared/save-age";
import { createShapeMemory } from "./shape-memory";

const saved = (builtAt: number) => ({
  shapes: RESEARCH.shapes.slice(0, 4),
  squares: RESEARCH.squares,
  builtAt,
});
const LAYOUT = {
  shapes: [{ x: 60, y: 60, angle: 0 }],
  owners: [0],
  offeredAgain: [7],
};

test("the last move counts until a Save can show it", () => {
  const memory = createShapeMemory();
  expect(memory.layout(1, saved(5)).sure).toBe(true);
  memory.moved(1, LAYOUT, 1000, false);
  expect(memory.layout(1, saved(1000 + SAVE_TRAVEL_MS))).toEqual({
    ...LAYOUT,
    sure: false,
  });
  expect(memory.layout(1, saved(1001 + SAVE_TRAVEL_MS))).toMatchObject({
    shapes: saved(0).shapes,
    offeredAgain: [],
    sure: true,
  });
});

test("the Additive part is one character's, and is published", () => {
  const seen: (ResearchAdditive | null)[] = [];
  const memory = createShapeMemory((additive) => seen.push(additive));
  memory.measured(1, MULTIPLIER, 9);
  expect(memory.outside(1)).toEqual(MULTIPLIER);
  expect(memory.outside(2)).toBeNull();
  // Another character's Run in between takes nothing away (#757).
  memory.looks(2, 10, false);
  expect(memory.outside(1)).toEqual(MULTIPLIER);
  memory.doubted(1);
  expect(memory.outside(1)).toBeNull();
  expect(seen).toEqual([{ character: 1, ...MULTIPLIER, at: 9 }, null]);
});

test("a layout left undone is forgotten after a day", () => {
  const memory = createShapeMemory();
  memory.startsOn(1, LAYOUT.shapes, 0);
  expect(memory.undone(1, 86_399_999)).toEqual([{ x: 60, y: 60 }]);
  expect(memory.undone(1, 86_400_000)).toBeNull();
  memory.finished(1);
  expect(memory.undone(1, 1)).toBeNull();
});
