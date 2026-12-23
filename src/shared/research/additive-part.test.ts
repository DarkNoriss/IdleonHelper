import { describe, expect, it } from "bun:test";
import { outsideFromRates, outsideOf } from "./additive-part";
import { assumedMultiplier } from "./lens-plan";
import { lensSum } from "./rules";
import {
  KNOWN,
  MULTIPLIER,
  SCREEN_RATE,
  withOwners,
} from "./testing/known-account";

/** The rates #365 read on screen: with the hexagon back but squares 70 and 89
 *  lost to the circle, and with the hexagon away. */
const BACK = {
  account: withOwners(KNOWN, { 70: 1, 89: 1 }),
  perHour: 13_095_199,
};
const AWAY = {
  account: withOwners(KNOWN, {
    70: 1,
    89: 1,
    90: null,
    91: 0,
    92: null,
    110: null,
    111: null,
    112: null,
  }),
  perHour: 12_721_648,
};

describe("the Additive part from two rates", () => {
  it("is the one two shape layouts gave on screen (#365)", () => {
    const { otherAdditive, otherFactors } = outsideFromRates(BACK, AWAY)!;
    expect(otherAdditive).toBeCloseTo(MULTIPLIER.otherAdditive, 1);
    expect(otherFactors / MULTIPLIER.otherFactors).toBeCloseTo(1, 4);
  });

  it("is not told by rates that change nothing in the sum, or are too short", () => {
    const start = { account: KNOWN, perHour: SCREEN_RATE };
    // Square 70 has a factor of its own.
    const other = withOwners(KNOWN, { 70: 1 });
    expect(outsideFromRates(start, start)).toBeNull();
    expect(
      outsideFromRates(start, { account: other, perHour: 13_095_199 })
    ).toBeNull();
    expect(
      outsideFromRates({ ...BACK, perHour: 131 }, { ...AWAY, perHour: 127 })
    ).toBeNull();
  });

  it("is refused when the rates say that less than nothing is outside", () => {
    expect(outsideFromRates(BACK, { ...AWAY, perHour: 5_000_000 })).toBeNull();
  });
});

describe("the multiplier to plan with", () => {
  const whole = SCREEN_RATE / lensSum(KNOWN).value;

  it("keeps the measured Additive part while the multiplier moves by 5%", () => {
    const { outside, measured } = outsideOf(KNOWN, whole * 1.04, MULTIPLIER);
    expect(measured).toBe(true);
    expect(outside.otherAdditive).toBe(MULTIPLIER.otherAdditive);
    expect(outside.otherFactors / MULTIPLIER.otherFactors).toBeCloseTo(1.04, 6);
  });

  it("does not count what the app works out: a Grid shape that moved", () => {
    const moved = withOwners(KNOWN, { 93: null, 94: null });
    // 8,922,115 on screen (#365): a third less.
    const less = 8_922_115 / lensSum(moved).value;
    expect(outsideOf(moved, less, MULTIPLIER).measured).toBe(true);
  });

  it("asks for a new measurement beyond that, and without one", () => {
    for (const known of [MULTIPLIER, null]) {
      expect(outsideOf(KNOWN, whole * 1.06, known)).toEqual({
        outside: assumedMultiplier(KNOWN, whole * 1.06),
        measured: false,
      });
    }
  });
});
