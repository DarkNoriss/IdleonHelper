import { describe, expect, it } from "bun:test";
import { defaultContext, parseBoard } from "./board";
import {
  burstStop,
  liftProgress,
  type PlanEnd,
  planEndsOf,
  STOP_PLAN_ENDS,
} from "./burst-stop";
import { HOLD_BUDGET, planBurst } from "./hold";
import { comboObjective, type PlanStep } from "./planner";

const context = defaultContext(60, { wind: true, comboMeter: true });
const board = parseBoard(["35 35"]);

/** Plan ends with this Burst's lift Progress so far at each. */
const endsOf = (progress: readonly number[]): PlanEnd[] =>
  progress.map((p, i) => ({ plans: i + 1, board, context, progress: p }));

/** The next Burst's forecast after a stop at each plan end, by plans. */
const nextOf =
  (next: readonly number[]) =>
  (end: PlanEnd): number =>
    next[end.plans - 1]!;

describe("burstStop (ADR 0048)", () => {
  it("cuts the Burst where playing on leaves the next Burst no staircase", () => {
    // Plans 4 and 5 add little now and leave the next Burst low.
    const stop = burstStop(
      { ends: endsOf([1e17, 8e17, 1.15e18, 1.16e18, 1.16e18]), cookTier: 35 },
      nextOf([1e18, 1.2e18, 1.7e18, 5e15, 5e15])
    );
    expect(stop).toEqual({
      plans: 3,
      of: 5,
      picked: { plans: 3, now: 1.15e18, next: 1.7e18 },
      full: { plans: 5, now: 1.16e18, next: 5e15 },
    });
  });

  it("plays the whole Burst when its last plan end is best", () => {
    const stop = burstStop(
      { ends: endsOf([1e17, 8e17, 1.2e18]), cookTier: 35 },
      nextOf([1e18, 1e18, 1e18])
    );
    expect(stop?.plans).toBe(3);
    expect(stop?.of).toBe(3);
  });

  it("gives a tie to the longer Burst", () => {
    const stop = burstStop(
      { ends: endsOf([1e18, 1e18, 1e18, 5e17]), cookTier: 35 },
      nextOf([1e18, 1e18, 1e18, 1e18])
    );
    // Plans 1 to 3 tie at 2e18; the longest of them stands.
    expect(stop?.plans).toBe(3);
  });

  it("weighs only the last 8 plan ends", () => {
    const weighed: number[] = [];
    const stop = burstStop(
      {
        ends: endsOf([...Array(11).keys()].map((n) => n * 1e17)),
        cookTier: 35,
      },
      (end) => {
        weighed.push(end.plans);
        // Plan 1 would win by far, but it is not weighed.
        return end.plans === 1 ? 1e20 : 0;
      }
    );
    expect(weighed.sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
    expect(stop?.plans).toBe(11);
  });

  it("has nothing to cut in a Burst of one plan", () => {
    expect(burstStop({ ends: endsOf([1e18]), cookTier: 35 }, () => 0)).toBe(
      null
    );
    expect(burstStop({ ends: [], cookTier: 35 }, () => 0)).toBe(null);
  });
});

describe("planEndsOf", () => {
  const step = (from: number, at: number): PlanStep =>
    ({
      lifts: from === 0 ? [] : [{ from, to: from + 1, at }],
      prediction: parseBoard([String(at)]),
      context,
    }) as unknown as PlanStep;

  it("splits the forecast at its plan ends with the lift Progress so far", () => {
    const steps = [step(40, 1), step(0, 2), step(50, 3), step(41, 4)];
    const ends = planEndsOf({ steps, planEnds: [2, 3, 4] }, context);
    expect(ends.map((e) => e.plans)).toEqual([1, 2, 3]);
    expect(ends.map((e) => e.progress)).toEqual([
      2 ** 39,
      2 ** 39 + 2 ** 49,
      2 ** 39 + 2 ** 49 + 2 ** 40,
    ]);
    expect(ends[1]!.board).toBe(steps[2]!.prediction);
    expect(liftProgress(steps)).toBe(ends[2]!.progress);
  });

  it("keeps the last 8 plan ends", () => {
    const steps = [...Array(11).keys()].map((n) => step(40, n + 1));
    const ends = planEndsOf(
      { steps, planEnds: steps.map((_, i) => i + 1) },
      context
    );
    expect(ends).toHaveLength(STOP_PLAN_ENDS);
    expect(ends[0]!.plans).toBe(4);
    expect(ends[0]!.progress).toBe(4 * 2 ** 39);
  });
});

describe("burstStop on the real planner", () => {
  /** The Burst forecast Combo first, as the Arrangement's pick plans it. */
  const stopOn = (rows: readonly string[]) => {
    const forecast = planBurst(
      parseBoard(rows),
      context,
      () => comboObjective(),
      HOLD_BUDGET
    );
    return burstStop({ ends: planEndsOf(forecast, context), cookTier: 35 });
  };

  it("cuts a Burst whose last plans Merge the staircase's pairs into singles", () => {
    // Played to its end, the Burst leaves one sushi of each high Tier and
    // nothing to climb them: the next Burst lifts about 6e14.
    const stop = stopOn([
      "57 57 56 56 55 55 54 54 53 53 52 52 51 51 50",
      "50 49 49 48 48 47 47 46 46 45 45 44 44 43 43",
      "42 41 40 39 38 37 36 35 35 35 35 35 35 35 35",
    ]);
    expect(stop?.of).toBe(5);
    expect(stop?.plans).toBeLessThan(5);
    expect(stop!.picked.now + stop!.picked.next).toBeGreaterThan(
      stop!.full.now + stop!.full.next
    );
  });

  it("plays the whole Burst when its end leaves the next Burst as much", () => {
    const stop = stopOn([
      "58 57 56 55 54 53 52 51 50 49 48 47 46 45 44",
      "43 42 41 40 39 38 37 36 35 35 35 35 35 35 35",
      "35 35 35 35 35 35 35 35 35 35 35 35 35 35 35",
    ]);
    expect(stop?.plans).toBe(stop?.of);
  });
});
