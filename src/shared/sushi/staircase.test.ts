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
import { moveStaircase, replayLine } from "./staircase";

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
    result: moveStaircase(planned, COOK_TIER, objective, HOLD_BUDGET),
  };
};

describe("moveStaircase (ADR 0060)", () => {
  it("starts soak 13's second staircase above the T35 the planner's start left out of reach", () => {
    const { planned, result } = moved(SOAK_13);
    expect(slotName(result!.move.planned)).toBe("r5c6");
    expect(result!.move.start).toBeLessThanOrEqual(R5C0);
    expect(result!.move.plannedProgress).toBe(liftProgress(planned.steps));
    expect(result!.move.progress).toBe(liftProgress(result!.forecast.steps));
    expect(result!.move.progress).toBeGreaterThan(
      1.2 * result!.move.plannedProgress
    );
    expect(result!.forecast.comboScore).toBeGreaterThan(40_000);
  });

  it("with the T35/T34 step 8 Slots from the end, the worst case: twice the Progress", () => {
    const { result } = moved(withT34(8));
    expect(result!.move.start).toBeLessThanOrEqual(R5C0);
    expect(result!.move.progress).toBeGreaterThan(
      1.9 * result!.move.plannedProgress
    );
    expect(result!.forecast.comboScore).toBeGreaterThan(36_000);
  });

  it("forecasts a Burst that is played as it says: one line of drags, split into plans", () => {
    const { result } = moved(SOAK_13);
    const { steps, planEnds, board, comboScore, merges } = result!.forecast;
    const line = replayLine(SOAK_13, context, steps)!;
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
    expect(moveStaircase(none, COOK_TIER, objective, HOLD_BUDGET)).toBeNull();
  });
});

describe("replayLine", () => {
  const drags = [
    { kind: "merge", from: 0, to: 1 },
    { kind: "merge", from: 3, to: 1 },
  ] as const;

  it("predicts the drags again on the Board as read", () => {
    // The first Merge lifts the 34 to 35; as read, that sushi is a 33.
    const steps = replayLine(parseBoard(["35 35 33 36"]), context, drags);
    expect(steps?.map((s) => s.lifts.map((l) => l.to))).toEqual([[34], [35]]);
  });

  it("is null when a drag is no longer the Merge it was", () => {
    expect(replayLine(parseBoard(["35 35 34 37"]), context, drags)).toBeNull();
    expect(replayLine(parseBoard([". 35 34 36"]), context, drags)).toBeNull();
  });
});
