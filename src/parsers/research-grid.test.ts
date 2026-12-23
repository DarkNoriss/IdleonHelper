import { describe, expect, it } from "bun:test";
import type { IdleonRawData } from "@/types/raw-json";
import { computeGridAllMulti, readGridBonus } from "./research-grid";
import { parseSushiStation } from "./sushi-station";

/** A Save with one character and some Grid squares. */
const root = (edit: {
  levels?: Record<number, number>;
  shapes?: Record<number, number>;
  divinity?: number;
  clouds?: Record<string, number>;
}): IdleonRawData => {
  const levels = Array.from({ length: 25 }, () => 1);
  levels[14] = edit.divinity ?? 1;
  return {
    Research: JSON.stringify([
      Array.from({ length: 240 }, (_, i) => edit.levels?.[i] ?? 0),
      Array.from({ length: 240 }, (_, i) => edit.shapes?.[i] ?? -1),
    ]),
    Lv0_0: levels,
    PTimeAway_0: 1,
    WeeklyBoss: JSON.stringify(edit.clouds ?? {}),
  };
};

describe("the factor on every Research grid bonus", () => {
  it("is 1 with nothing owned, and on a Save without Research", () => {
    expect(computeGridAllMulti(root({}), null)).toBe(1);
    expect(computeGridAllMulti({}, null)).toBe(1);
  });

  it("takes 5% from King Doot with square 173, at Divinity 2 or more", () => {
    const doot = { l: ["0,0,0,269,0"] };
    const levels = { 173: 1 };
    const at = (divinity: number) =>
      computeGridAllMulti(root({ levels, divinity }), doot);
    expect(at(1)).toBe(1);
    expect(at(2)).toBeCloseTo(1.05, 10);
    expect(computeGridAllMulti(root({ divinity: 2 }), doot)).toBe(1);
  });

  it("takes 15% from companion 55, 25% from an upgraded one", () => {
    const with55 = (entry: string) =>
      computeGridAllMulti(root({}), { l: [entry] });
    expect(with55("55,0,0,1,0")).toBeCloseTo(1.15, 10);
    expect(with55("55,0,0,1,1")).toBeCloseTo(1.25, 10);
  });

  it("takes 1% from each finished cloud", () => {
    const clouds = { d_71: -1, d_72: 3, d_76: -1 };
    expect(computeGridAllMulti(root({ clouds }), null)).toBeCloseTo(1.02, 10);
  });
});

describe("a Grid square's bonus", () => {
  it("grows with its level, its Grid shape and the factor on all", () => {
    // Shape 2 adds 50%: 25 * 2 * 1.5 * 1.06.
    const grid = root({ levels: { 189: 2 }, shapes: { 189: 2 } });
    expect(readGridBonus(grid, 189, 25, 1.06)).toBeCloseTo(79.5, 10);
    expect(readGridBonus(root({ levels: { 189: 2 } }), 189, 25, 1)).toBe(50);
    expect(readGridBonus(root({}), 189, 25, 1.06)).toBe(0);
  });
});

describe("companion 147 in the Button's Sushi bonus", () => {
  it("gives 50% more, 75% upgraded", () => {
    const bonus = (companions: string[]) => {
      const OptLacc = Array.from({ length: 607 }, () => 0);
      OptLacc[594] = 45;
      return parseSushiStation({
        data: { ...root({}), OptLacc, Sushi: "[[],[],[],[],[],[],[],[]]" },
        companion: { l: companions },
      })!.externalSources.buttonBonus2;
    };
    expect(bonus([])).toBe(10);
    expect(bonus(["147,0,0,1,0"])).toBe(15);
    expect(bonus(["147,0,0,1,1"])).toBe(17.5);
  });
});
