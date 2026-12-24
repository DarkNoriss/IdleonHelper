// The 30-day forecast (#421): daily plans against the layout left alone.
import { describe, expect, it } from "bun:test";
import { forecastResearch, landmarksOf } from "./forecast";
import { playForward } from "./rules";
import { KNOWN, MULTIPLIER } from "./testing/known-account";

describe("the known account's forecast", () => {
  const forecast = forecastResearch({
    account: KNOWN,
    multiplier: MULTIPLIER,
    squares: KNOWN.squares,
  });
  const { days } = forecast;

  it("has a point for today and for each of the 30 days", () => {
    expect(days).toHaveLength(31);
    expect(days[0]).toEqual({ planned: 0, leftAlone: 0 });
  });

  it("plays the layout left alone as the rules do in one go", () => {
    const { earned } = playForward(KNOWN, MULTIPLIER, 720).value;
    expect(days[30]!.leftAlone / earned).toBeCloseTo(1, 9);
  });

  // The model of ADR 0056, recomputed in #410: about half the EXP per hour at
  // first, ahead in total between day 14 and day 30, and +30% then.
  it("falls behind at first and is ahead between day 14 and day 30", () => {
    expect(days[1]!.planned / days[1]!.leftAlone).toBeLessThan(0.6);
    expect(forecast.rateBack).toBeGreaterThan(3);
    expect(forecast.rateBack).toBeLessThan(14);
    expect(forecast.totalAhead).toBeGreaterThanOrEqual(14);
    expect(forecast.totalAhead).toBeLessThan(30);
    expect(forecast.gain).toBeGreaterThan(0.25);
    expect(forecast.gain).toBeLessThan(0.35);
    expect(forecast.proven).toBe(true);
    expect(forecast.missing).toEqual([]);
  });
});

it("names the bonuses it counts as 0", () => {
  const { jelly7: _, ...bonuses } = KNOWN.bonuses;
  const forecast = forecastResearch(
    {
      account: { ...KNOWN, bonuses },
      multiplier: MULTIPLIER,
      squares: KNOWN.squares,
    },
    2
  );
  expect(forecast.missing).toContain("jelly7");
});

it("has no gain in percent for a layout that earns nothing", () => {
  const forecast = forecastResearch(
    {
      account: { ...KNOWN, lenses: [] },
      multiplier: MULTIPLIER,
      squares: KNOWN.squares,
    },
    2
  );
  expect(forecast.gain).toBeNull();
  expect(forecast.days.at(-1)).toEqual({ planned: 0, leftAlone: 0 });
});

describe("when the rate is back and the total ahead", () => {
  /** Days from what each layout earns on each of them. */
  const daysOf = (planned: number[], leftAlone: number) => {
    const days = [{ planned: 0, leftAlone: 0 }];
    for (const earned of planned) {
      const last = days.at(-1)!;
      days.push({
        planned: last.planned + earned,
        leftAlone: last.leftAlone + leftAlone,
      });
    }
    return days;
  };

  it("the rate where the total stops falling behind, not at a short high", () => {
    // Behind by 5, 9, 8, 13, 10, 7, 4, 1, then ahead by 2.
    const days = daysOf([5, 6, 11, 5, 13, 13, 13, 13, 13], 10);
    expect(landmarksOf(days)).toEqual({ rateBack: 4, totalAhead: 9 });
  });

  it("the total only where it stays ahead", () => {
    // Behind by 5, ahead by 1, behind by 1, ahead by 2.
    expect(landmarksOf(daysOf([5, 16, 8, 13], 10))).toEqual({
      rateBack: 1,
      totalAhead: 4,
    });
  });

  it("neither when the days end before", () => {
    expect(landmarksOf(daysOf([5, 5], 10))).toEqual({
      rateBack: null,
      totalAhead: null,
    });
  });

  it("both from today when nothing is given up", () => {
    expect(landmarksOf(daysOf([11, 12], 10))).toEqual({
      rateBack: 0,
      totalAhead: 0,
    });
  });

  it("no day ahead when both earn the same", () => {
    expect(landmarksOf(daysOf([10, 10], 10))).toEqual({
      rateBack: 0,
      totalAhead: null,
    });
  });
});

it("leaves the Lenses where they lie when they are the player's", () => {
  const { days, gain } = forecastResearch(
    {
      account: KNOWN,
      multiplier: MULTIPLIER,
      squares: KNOWN.squares,
      lensesStay: true,
    },
    3
  );
  expect(days.map(({ planned }) => planned)).toEqual(
    days.map(({ leftAlone }) => leftAlone)
  );
  expect(gain).toBe(0);
});
