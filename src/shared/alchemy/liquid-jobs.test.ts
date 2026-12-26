import { describe, expect, it } from "bun:test";
import type { SavedLiquid } from "@/types/alchemy";
import {
  liquidLevelPrice,
  progressAfter,
  type Overflow,
  planOverflow,
  planStoredLevels,
} from "./liquid-jobs";

const at = (level: number | null, progress: number | null = 0) => ({
  level,
  progress,
});
const liquid = (more: Partial<SavedLiquid> = {}): SavedLiquid => ({
  amount: 100,
  cap: { atLeast: 100, missing: [] },
  rate: { atLeast: 10, missing: [] },
  places: 2,
  capLevel: at(0),
  rateLevel: at(0),
  ...more,
});

describe("the levels stored progress pays for", () => {
  it("have the prices of the write-up of #634", () => {
    expect([0, 49, 99].map(liquidLevelPrice)).toEqual([3, 1709, 5950]);
  });

  it("take one click each, up to 25 levels a click", () => {
    const some = liquid({ capLevel: at(49, 1709), rateLevel: at(49, 1708) });
    expect(planStoredLevels([some], [5])).toEqual({
      state: "todo",
      because: null,
      clicks: [{ liquid: 0, upgrade: "cap", levels: 1, clicks: 1 }],
    });
    // The first 26 levels take 6,800 or so, and the first 25 less.
    const many = planStoredLevels([liquid({ rateLevel: at(0, 7500) })], [5]);
    expect(many.clicks[0]!.levels).toBeGreaterThan(25);
    expect(many.clicks[0]!.clicks).toBe(2);
  });

  it("need the two liquids that a click can take", () => {
    const both = liquid({ capLevel: at(0, 3), rateLevel: at(0, 3) });
    expect(planStoredLevels([both], [3.9]).clicks).toHaveLength(1);
    expect(planStoredLevels([both], [1.9])).toEqual({
      state: "nothingToDo",
      because: "tooLittleFree",
      clicks: [],
    });
    expect(planStoredLevels([both], [null])).toEqual({
      state: "unknown",
      because: "freeUnread",
      clicks: [],
    });
  });

  it("leave the rest of the progress, never less than none", () => {
    // 3 for the first level and 6 for the second.
    const second = liquidLevelPrice(1);
    expect(progressAfter({ level: 0, progress: 20 }, 2)).toBe(18 - second);
    expect(progressAfter({ level: 0, progress: 3 }, 0)).toBe(4);
    expect(progressAfter({ level: 0, progress: 3 }, 9)).toBe(0);
  });

  it("are none, or not known", () => {
    expect(planStoredLevels([liquid(), "locked"], [5, 0])).toMatchObject({
      state: "nothingToDo",
      because: "noneStored",
    });
    expect(planStoredLevels([null], [null])).toMatchObject({
      state: "unknown",
    });
    expect(
      planStoredLevels([liquid({ capLevel: at(null) })], [5])
    ).toMatchObject({ state: "unknown", because: "unread" });
  });
});

describe("liquid that would run over", () => {
  const plan = (more: Partial<Overflow> = {}, liquids = [liquid()]) =>
    planOverflow(liquids, {
      isOn: true,
      left: [100],
      caps: [120],
      hours: 3,
      overflowLevel: 0,
      dearest: [0],
      ...more,
    });

  it("goes into Rate, and no more of it", () => {
    // 100 held and 30 more to come, over a cap of 120
    expect(plan().spends).toEqual([{ liquid: 0, upgrade: "rate", amount: 10 }]);
    expect(plan({ hours: 2 })).toMatchObject({
      state: "nothingToDo",
      because: "nothingRunsOver",
      spends: [],
    });
  });

  it("goes into Cap when something wanted costs more than the cap", () => {
    expect(plan({ dearest: [121] }).spends[0]?.upgrade).toBe("cap");
    expect(plan({ dearest: [120] }).spends[0]?.upgrade).toBe("rate");
  });

  it("is left to the Equinox upgrade once that takes half of it", () => {
    // 45% at level 5, 54% at level 6
    expect(plan({ overflowLevel: 5 }).state).toBe("todo");
    expect(plan({ overflowLevel: 6 })).toMatchObject({
      state: "nothingToDo",
      because: "equinoxTakesIt",
    });
    expect(plan({ overflowLevel: null }).state).toBe("unknown");
  });

  it("is left alone while that is switched off", () => {
    expect(plan({ isOn: false })).toEqual({
      state: "nothingToDo",
      because: "switchedOff",
      spends: [],
    });
    expect(plan({ isOn: false, overflowLevel: 6 }).because).toBe(
      "equinoxTakesIt"
    );
  });

  it("is not known while only a least cap is", () => {
    expect(plan({ caps: [null] })).toMatchObject({
      state: "unknown",
      because: "capUnread",
      spends: [],
    });
  });
});
