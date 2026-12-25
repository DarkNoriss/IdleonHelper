import { describe, expect, it } from "bun:test";
import type { PayToWin, SavedCauldron } from "@/types/alchemy";
import {
  barOf,
  boostPrice,
  cauldronDone,
  newBubbleChance,
  planCauldrons,
} from "./cauldron-jobs";

// The expected prices are from the write-up of #634.

const at = (level: number | null, progress: number | null = 0) => ({
  level,
  progress,
});
/** Power has 34 Bubbles. */
const cauldron = (more: Partial<SavedCauldron> = {}): SavedCauldron => ({
  progress: 1e12,
  speed: at(170),
  luck: at(170),
  cost: at(170),
  extra: at(170),
  bubblesFound: 34,
  places: 2,
  ...more,
});
const none = { level: 0, highest: 1 };
const PAID = {
  cauldrons: Array.from({ length: 4 }, () => ({
    speed: none,
    newBubble: none,
    boostReq: none,
  })),
} as unknown as PayToWin;

const plan = (more: Partial<SavedCauldron> = {}) =>
  planCauldrons([cauldron(more), cauldron(), cauldron(), cauldron()], PAID)[0]!;

describe("the bars", () => {
  it("grow with the Bubbles found", () => {
    expect([0, 4].map(barOf)).toEqual([0.01, 20]);
    expect([5, 10].map((found) => Math.round(barOf(found)))).toEqual([
      88, 5088,
    ]);
    expect(barOf(33) / 1e6).toBeCloseTo(52.2, 1);
  });

  it("find the next Bubble ever less often", () => {
    const chance = (bubblesFound: number, ivory = false) =>
      100 * newBubbleChance({ bubblesFound, luck: 0, newBubble: 0, ivory });
    expect(chance(5)).toBeCloseTo(14, 1);
    expect(chance(10)).toBeCloseTo(2.2, 1);
    expect(chance(10, true)).toBeCloseTo(3.3, 1);
    expect(
      100 *
        newBubbleChance({
          bubblesFound: 5,
          luck: 20,
          newBubble: 100,
          ivory: false,
        })
      // x2 by Luck and x2.25 by Pay 2 Win
    ).toBeCloseTo(63.1, 1);
  });

  it("buy Boosts at the known prices", () => {
    expect([0, 49].map((level) => boostPrice(level, 0))).toEqual([5, 67_782]);
    expect(boostPrice(99, 0) / 1e6).toBeCloseTo(7, 1);
    expect(boostPrice(169, 0) / 1e9).toBeCloseTo(2.26, 2);
    // 35% off at Boost Req 100
    expect(boostPrice(169, 100) / 1e9).toBeCloseTo(1.47, 2);
  });
});

describe("what a cauldron's bar goes into", () => {
  // With 10 found: a bar of 5,088 at 2.2% is about 231,000 for the next one,
  // and 3% of it 6,900. A Boost from 24 to 25 takes 3,866, from 29 to 30 7,308.
  const missing = (more: Partial<SavedCauldron>) =>
    plan({ bubblesFound: 10, luck: at(0), ...more });

  it("is the cheapest Boost while that is little against the next Bubble", () => {
    expect(missing({ speed: at(3), extra: at(2), luck: at(9) })).toMatchObject({
      state: "todo",
      next: "extra",
    });
  });

  it("is the next Bubble when every Boost costs too much", () => {
    const boosts = (level: number) =>
      missing({ speed: at(level), extra: at(level), luck: at(170) });
    // Luck 170 makes the next Bubble 9.5 times nearer: 3% is about 730.
    expect(boosts(5).next).toBe("speed");
    expect(boosts(30).next).toBe("newBubble");
  });

  it("never is Cost before all Bubbles are found", () => {
    expect(
      missing({ cost: at(0), speed: at(4), extra: at(4), luck: at(4) }).next
    ).toBe("speed");
  });

  it("is the cheapest Boost, Cost included, once all are found", () => {
    expect(plan({ cost: at(100), luck: at(120) })).toMatchObject({
      state: "todo",
      next: "cost",
    });
    // What was paid in already counts.
    expect(plan({ cost: at(120), luck: at(120, 1e6) }).next).toBe("luck");
    expect(plan({ cost: at(169) }).next).toBe("cost");
  });

  it("is nothing when all is found and at 170, never a new Bubble", () => {
    expect(plan()).toMatchObject({
      state: "done",
      because: "allFoundAndBoosted",
      next: null,
    });
  });

  it("waits for a full bar", () => {
    expect(plan({ bubblesFound: 10, progress: 5087 })).toMatchObject({
      state: "nothingToDo",
      because: "barNotFull",
      bars: 0,
    });
    expect(plan({ bubblesFound: 10, progress: 10_200 }).bars).toBe(2);
  });

  it("is not known when the Save does not say", () => {
    for (const more of [
      { bubblesFound: null },
      { bubblesFound: 10, progress: null },
      { bubblesFound: 10, speed: at(null) },
    ]) {
      expect(plan(more)).toMatchObject({ state: "unknown", because: "unread" });
    }
  });
});

describe("a cauldron that is done", () => {
  it("has every Bubble and all four Boosts, and may be unknown", () => {
    expect(cauldronDone(0, cauldron())).toBe(true);
    expect(cauldronDone(0, cauldron({ bubblesFound: 33 }))).toBe(false);
    expect(cauldronDone(1, cauldron({ bubblesFound: 33 }))).toBe(true);
    expect(cauldronDone(0, cauldron({ cost: at(169) }))).toBe(false);
    expect(cauldronDone(0, cauldron({ cost: at(null) }))).toBeNull();
    expect(cauldronDone(0, cauldron({ bubblesFound: null, cost: at(1) }))).toBe(
      false
    );
  });
});
