import { expect, test } from "bun:test";
import { RESEARCH } from "../../../../shared/research/testing/known-account";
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

test("a later Run knows of a checked move only that a newer Save has to show it", () => {
  const memory = createShapeMemory();
  memory.moved(1, LAYOUT, 1000, true);
  expect(memory.layout(1, saved(1000)).sure).toBe(true);
  memory.newRun();
  expect(memory.layout(1, saved(1000)).sure).toBe(false);
  expect(memory.shownFrom(1)).toBe(1000 + SAVE_TRAVEL_MS);
  expect(memory.layout(1, saved(1001 + SAVE_TRAVEL_MS)).sure).toBe(true);
});
