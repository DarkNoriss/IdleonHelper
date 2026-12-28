import { expect, test } from "bun:test";
import { KNOWN } from "../../../../shared/research/testing/known-account";
import { createLensMemory } from "./lens-memory";

test("each character's multiplier stays when another one plays", () => {
  const memory = createLensMemory();
  expect(memory.whyNoRate(1)).toContain("since the app started");
  memory.readRate(1, KNOWN, 36_628_419, 0);
  const own = memory.multiplier(1, KNOWN);
  expect(own).not.toBeNull();
  expect(memory.multiplier(2, KNOWN)).toBeNull();
  expect(memory.whyNoRate(2)).toContain("another character");
  memory.readRate(2, KNOWN, 40_108_424, 0);
  expect(memory.multiplier(1, KNOWN)).toBe(own);
  expect(memory.multiplier(1, { ...KNOWN, level: 1 })).toBeNull();
  expect(memory.whyNoRate(1)).toContain("changed since the last read");
});

test("where the Lenses are counts for every character, until a Save shows it", () => {
  const memory = createLensMemory();
  memory.dragged([], 1000, false);
  const saved = {
    lenses: [...KNOWN.lenses].map((lens) => ({ x: 0, y: 0, ...lens })),
    builtAt: 1000,
  };
  expect(memory.lenses(saved)).toMatchObject({ lenses: [], sure: false });
});
