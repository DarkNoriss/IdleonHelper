import { describe, expect, it } from "bun:test";
import {
  type Board,
  defaultContext,
  parseBoard,
  slotName,
  withSushi,
} from "./board";
import { HOLD_BUDGET, planBurst } from "./hold";
import { comboObjective, liftProgress } from "./planner";
import { pickStaircaseStart, replaySteps } from "./staircase";

const context = defaultContext(64, { wind: true, comboMeter: true });
const COOK_TIER = 34;
const objective = () => comboObjective();
/** Row 5, column 0. */
const R5C0 = 5 * 15;
const T35_ROW = Array(15).fill("35").join(" ");

/** Soak 13, Cycle 9 after its Arrangement (#397): 17 of the Cooks are T34. */
const SOAK_13 = parseBoard([
  "64 64 64 64 64 64 64 64 64 64 59 58 57 56 55",
  "54 53 52 51 50 49 49 48 47 46 45 44 43 42 41",
  "40 39 38 37 36 35 35 35 35 35 35 35 35 35 35",
  T35_ROW,
  T35_ROW,
  "35 35 35 35 35 35 35 35 34 34 34 34 34 34 34",
  "34 34 34 34 34 34 34 34 34 34 # # # # #",
]);

/** The same Board with `n` T34 at its end; the Cooks before them T35. */
const withT34 = (n: number): Board =>
  withSushi(
    SOAK_13,
    new Map(
      Array.from({ length: 65 }, (_, i) => [
        35 + i,
        35 + i >= 100 - n ? 34 : 35,
      ])
    )
  );

const moved = (board: Board) => {
  const planned = planBurst(board, context, objective, HOLD_BUDGET);
  return {
    planned,
    result: pickStaircaseStart(planned, COOK_TIER, objective, HOLD_BUDGET),
  };
};

describe("pickStaircaseStart (ADR 0060)", () => {
  /** Planned once: a full Board's forecasts take seconds. */
  const soak13 = moved(SOAK_13);

  it("starts soak 13's second staircase above the T35 the planner's start left out of reach", () => {
    const { planned, result } = soak13;
    expect(slotName(result!.staircase.planned)).toBe("r5c6");
    expect(result!.staircase.start).toBeLessThanOrEqual(R5C0);
    expect(result!.staircase.plannedProgress).toBe(liftProgress(planned.steps));
    expect(result!.staircase.progress).toBe(
      liftProgress(result!.forecast.steps)
    );
    expect(result!.staircase.progress).toBeGreaterThan(
      1.2 * result!.staircase.plannedProgress
    );
    expect(result!.forecast.comboScore).toBeGreaterThan(40_000);
  });

  it("with the T35/T34 step 8 Slots from the end, the worst case: twice the Progress", () => {
    const { result } = moved(withT34(8));
    expect(result!.staircase.start).toBeLessThanOrEqual(R5C0);
    expect(result!.staircase.progress).toBeGreaterThan(
      1.9 * result!.staircase.plannedProgress
    );
    expect(result!.forecast.comboScore).toBeGreaterThan(36_000);
  });

  it("with 25 T34, where the planner's Combo is the higher one, still takes the start with more Progress", () => {
    const { planned, result } = moved(withT34(25));
    expect(result!.staircase.progress).toBeGreaterThan(
      liftProgress(planned.steps)
    );
    expect(result!.forecast.comboScore).toBeLessThan(planned.comboScore);
  });

  it("takes the first Merge for the first staircase, not a Swap before it", () => {
    // A Swap, then one staircase in the Cook band: there is no second one.
    const start = parseBoard(["34 35 35 34 33 # # # # # # # # # #"]);
    const steps = replaySteps(start, context, [
      { kind: "swap", from: 3, to: 4 },
      { kind: "merge", from: 1, to: 2 },
    ])!;
    const forecast = {
      steps,
      planEnds: [2],
      comboScore: 0,
      merges: 1,
      board: steps[1]!.prediction,
    };
    expect(
      pickStaircaseStart(forecast, COOK_TIER, objective, HOLD_BUDGET)
    ).toBeNull();
  });

  it("forecasts a Burst that is played as it says: one line of drags, split into plans", () => {
    const { result } = soak13;
    const { steps, planEnds, board, comboScore, merges } = result!.forecast;
    const line = replaySteps(SOAK_13, context, steps)!;
    expect(line.at(-1)!.prediction.positions).toEqual(board.positions);
    expect(line.reduce((n, s) => n + s.comboScore, 0)).toBe(comboScore);
    expect(steps.filter((s) => s.kind === "merge")).toHaveLength(merges);
    expect(planEnds.at(-1)).toBe(steps.length);
    planEnds.forEach((end, i) => {
      const length = end - (planEnds[i - 1] ?? 0);
      expect(length).toBeGreaterThan(0);
      expect(length).toBeLessThanOrEqual(HOLD_BUDGET.depth);
    });
  });

  it("keeps the planner's Burst when there is no second staircase", () => {
    const { result } = moved(
      parseBoard(["40 40 39 38 37 # # # # # # # # # #"])
    );
    expect(result).toBeNull();
    const none = planBurst(
      parseBoard(["1 2 3"]),
      context,
      objective,
      HOLD_BUDGET
    );
    expect(
      pickStaircaseStart(none, COOK_TIER, objective, HOLD_BUDGET)
    ).toBeNull();
  });
});

describe("replaySteps", () => {
  const drags = [
    { kind: "merge", from: 0, to: 1 },
    { kind: "merge", from: 3, to: 1 },
  ] as const;

  it("predicts the drags again on the Board as read", () => {
    // The first Merge lifts the 34 to 35; as read, that sushi is a 33.
    const steps = replaySteps(parseBoard(["35 35 33 36"]), context, drags);
    expect(steps?.map((s) => s.lifts.map((l) => l.to))).toEqual([[34], [35]]);
  });

  it("is null when a drag is no longer the Merge it was", () => {
    expect(replaySteps(parseBoard(["35 35 34 37"]), context, drags)).toBeNull();
    expect(replaySteps(parseBoard([". 35 34 36"]), context, drags)).toBeNull();
  });
});
