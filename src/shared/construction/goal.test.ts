import { describe, expect, it } from "bun:test";
import type { ConstructionSave } from "@/types/construction-save";
import {
  type AutoMeasure,
  autoWeights,
  type FixedGoal,
  type GoalWeights,
  goalScore,
  goalWeights,
} from "./goal";
import { constructionCogs, layCogs } from "./rules";
import { GEM_SHOP, sampleConstruction, withCogs } from "./testing/sample";

const GOALS: FixedGoal[] = ["flags", "build", "exp"];

/** Flaggy rate, EXP, build rate. */
const listed = (weights: GoalWeights) => [
  weights.flaggyRate,
  weights.constructionExp,
  weights.buildRate,
];
const weigh = (save: ConstructionSave) =>
  GOALS.map((goal) => listed(goalWeights(save, goal)));

const withLocks = (locked: (slot: number) => boolean): ConstructionSave => {
  const save = sampleConstruction(GEM_SHOP);
  const lock = <T extends ConstructionSave["board"][number]>(place: T): T => ({
    ...place,
    open: !locked(place.slot),
    filled: locked(place.slot) ? 0 : null,
  });
  return {
    ...save,
    board: save.board.map(lock),
    sideColumns: save.sideColumns.map(lock),
  };
};

describe("the weights of the Cog board goal", () => {
  it("lead with the Flaggy rate while a Cog slot is locked", () => {
    expect(weigh(sampleConstruction(GEM_SHOP))).toEqual([
      [4, 1, 1],
      [0.05, 1, 4],
      [0.05, 4, 1],
    ]);
  });

  it("leave the Flaggy rate out with nothing left to unlock", () => {
    const nothingLocked = [
      [0, 1, 1],
      [0, 1, 4],
      [0, 4, 1],
    ];
    expect(weigh(withLocks(() => false))).toEqual(nothingLocked);
    // Side columns that are not there yet take no Flag.
    expect(
      weigh({ ...withLocks((slot) => slot >= 96), sideColumnsOpen: false })
    ).toEqual(nothingLocked);
  });
});

describe("the weights of Auto", () => {
  const measured = (days: number | null): AutoMeasure => ({
    next: days === null ? null : { slot: 0, days },
    flaggyRate: 1,
  });

  it("count the Flaggy rate fully up to 365 days, and next to nothing above", () => {
    expect(listed(autoWeights(measured(365)))).toEqual([1, 1, 4]);
    expect(listed(autoWeights(measured(365.001)))).toEqual([0.05, 1, 4]);
  });

  it("never drop it while a Cog slot is locked", () => {
    expect(listed(autoWeights(measured(null)))).toEqual([0.05, 1, 4]);
    expect(listed(autoWeights(null))).toEqual([0, 1, 4]);
  });
});

describe("the score", () => {
  it("counts the boost of a Cog on the Flag beside it", () => {
    const cogs = {
      0: { name: "Player_Hero1", a: 1000, b: 100, c: 10 },
      40: { name: "Cog3A00ri", j: 60, h: "right" },
    };
    const save = withLocks((slot) => slot === 41);
    const score = goalScore(save, goalWeights(save, "flags"));
    const account = constructionCogs(withCogs(cogs));
    const beside = layCogs(account);
    const away = layCogs(account);
    away.swap(40, 90);
    // A single Flag stands on 41: x1.6 for 4 of the 6 weights
    expect(score(beside) - score(away)).toBeCloseTo((4 / 6) * Math.log(1.6), 9);
  });

  it("stays a number for a board that gives nothing", () => {
    const save = withCogs({});
    const board = layCogs(constructionCogs(save));
    expect(goalScore(save, goalWeights(save, "flags"))(board)).toBeFinite();
  });
});
