import { expect, test } from "bun:test";
import { lensSum } from "../../../../shared/research/rules";
import { KNOWN } from "../../../../shared/research/testing/known-account";
import type { ResearchRate } from "../../../../types/scripts";
import { SAVE_TRAVEL_MS } from "../../_shared/save-age";
import { createLensMemory } from "./lens-memory";

const LENSES = KNOWN.lenses.map((lens) => ({ x: 0, y: 0, ...lens }));

test("a rate read on screen is published with its multiplier", () => {
  const seen: ResearchRate[] = [];
  const memory = createLensMemory((rate) => seen.push(rate));
  memory.readRate(1, KNOWN, 36_628_419, 5);
  expect(seen).toEqual([
    {
      character: 1,
      perHour: 36_628_419,
      multiplier: 36_628_419 / lensSum(KNOWN).value,
      at: 5,
    },
  ]);
  // Without a Lens that earns there is no multiplier.
  memory.readRate(1, { ...KNOWN, lenses: [] }, 0, 6);
  expect(seen).toHaveLength(1);
});

test("where the Lenses are counts for every character, until a Save shows it", () => {
  const memory = createLensMemory();
  memory.dragged([], 1000, false);
  const saved = { lenses: LENSES, builtAt: 1000 };
  expect(memory.lenses(saved)).toMatchObject({ lenses: [], sure: false });
});

test("a later Run knows of a checked drag only that a newer Save has to show it", () => {
  const memory = createLensMemory();
  memory.dragged([], 1000, true);
  const saved = { lenses: LENSES, builtAt: 1000 };
  expect(memory.lenses(saved).sure).toBe(true);
  memory.newRun();
  expect(memory.lenses(saved).sure).toBe(false);
  expect(memory.shownFrom()).toBe(1000 + SAVE_TRAVEL_MS);
  const newer = { lenses: LENSES, builtAt: 1001 + SAVE_TRAVEL_MS };
  expect(memory.lenses(newer)).toEqual({ lenses: LENSES, sure: true });
});
