import { describe, expect, it } from "bun:test";
import {
  nextVialPrices,
  planVialAttempts,
  planVialLevels,
  type VialStock,
  type VialWishes,
} from "./vial-jobs";
import { VIALS } from "./vials";

const vialOf = (name: string): number => {
  const found = VIALS.find((one) => one.name === name);
  if (!found) {
    throw new Error(`no Vial ${name}`);
  }
  return found.vial;
};

/** Every Vial at the highest level but those named. */
const levelsOf = (
  named: Record<string, number | null>,
  rest = 13
): (number | null)[] => {
  const levels: (number | null)[] = VIALS.map(() => rest);
  for (const [name, level] of Object.entries(named)) {
    levels[vialOf(name)] = level;
  }
  return levels;
};

const WISHES: VialWishes = { skippedVials: new Set(), keep: {} };

const stock = (
  named: Record<string, number | null>,
  storage: VialStock["storage"],
  more: Partial<VialStock> = {}
): VialStock => ({
  levels: levelsOf(named),
  liquids: [1000, 1000, 1000, 1000],
  storage,
  uncountedStacks: [],
  buildingSalts: [0, 0, 0, 0, 0, 0],
  ...more,
});

const levels = (...input: Parameters<typeof planVialLevels>) =>
  planVialLevels(...input).levels.map(({ vial, level }) => [vial.name, level]);

describe("the levels of Vials", () => {
  it("are all that can be paid, the cheapest first", () => {
    // Copper Corona: 1,000 from level 2, 2,500 from 3. Sippy Splinters: 100
    // from level 1, 1,000 from 2.
    const from = stock(
      { "Copper Corona": 2, "Sippy Splinters": 1 },
      { Copper: 3500, OakTree: 1099 }
    );
    expect(levels(from, WISHES)).toEqual([
      ["Sippy Splinters", 1],
      ["Copper Corona", 2],
      ["Copper Corona", 3],
    ]);
    const plan = planVialLevels(from, WISHES);
    expect(plan).toMatchObject({ state: "todo" });
    expect(plan.notPaid.map(({ why }) => why)).toEqual([
      "tooLittleMaterial",
      "tooLittleMaterial",
    ]);
    // 3 x 1, 3 x 2 and 3 x 3 of liquid 1
    expect(plan.left.liquids[0]).toBe(1000 - 18);
  });

  it("go to 13, where the last takes 1B of the item", () => {
    const from = (copper: number) =>
      stock({ "Copper Corona": 12 }, { Copper: copper });
    expect(levels(from(1e9), WISHES)).toEqual([["Copper Corona", 12]]);
    expect(planVialLevels(from(1e9 - 1), WISHES)).toMatchObject({
      state: "nothingToDo",
      because: "notPayable",
      notPaid: [{ why: "tooLittleMaterial" }],
    });
  });

  it("leave what is kept, and stacks the game has not counted", () => {
    const why = (
      named: Record<string, number>,
      storage: VialStock["storage"],
      more: Partial<VialStock> = {},
      wishes: Partial<VialWishes> = {}
    ) => {
      const plan = planVialLevels(stock(named, storage, more), {
        ...WISHES,
        ...wishes,
      });
      expect(plan.levels).toEqual([]);
      return plan.notPaid.map((one) => one.why);
    };
    const copper = { "Copper Corona": 1 };
    expect(why(copper, { Copper: 150 }, {}, { keep: { Copper: 51 } })).toEqual([
      "tooLittleMaterial",
    ]);
    expect(
      why(copper, { Copper: 1e7 }, { uncountedStacks: ["Copper"] })
    ).toEqual(["stackNotCounted"]);
    expect(why(copper, null)).toEqual(["unknown"]);
    expect(why(copper, { Copper: 150 }, { liquids: [2, 0, 0, 0] })).toEqual([
      "tooLittleLiquid",
    ]);
    expect(
      why(copper, { Copper: 150 }, {}, { skippedVials: new Set([0]) })
    ).toEqual(["skipped"]);
  });

  it("say when they are done, not found yet or not known", () => {
    const plan = (rest: number, named = {}) =>
      planVialLevels(stock({}, {}, { levels: levelsOf(named, rest) }), WISHES);
    expect(plan(13)).toMatchObject({ state: "done", because: "allHighest" });
    expect(plan(0)).toMatchObject({
      state: "notUnlocked",
      because: "noneFound",
    });
    expect(plan(13, { "Copper Corona": null })).toMatchObject({
      state: "unknown",
      because: "levelsUnread",
    });
  });
});

describe("what a Vial on its way keeps for itself", () => {
  it("is its next price, by item", () => {
    const named = { "Copper Corona": 4, "Sippy Splinters": 0 };
    expect(nextVialPrices(levelsOf(named), WISHES)).toEqual({ Copper: 10_000 });
    expect(
      nextVialPrices(levelsOf(named), {
        ...WISHES,
        skippedVials: new Set([0]),
      })
    ).toEqual({});
  });
});

describe("the Vial attempts", () => {
  const plan = (
    storage: VialStock["storage"],
    attempts: number | null = 3,
    named: Record<string, number | null> = {
      "Copper Corona": 0,
      "Sippy Splinters": 0,
      "Fly In My Drink": 0,
      "Gold Guzzle": 0,
    }
  ) => planVialAttempts(stock(named, storage), attempts, WISHES);

  it("drop the item with the best chance, at the same one that held most", () => {
    // 91% for Oak, 18% for Gold, 14% for the Fly
    const { items, missing, state } = plan({ Gold: 9e5, OakTree: 1, Bug1: 50 });
    expect(state).toBe("todo");
    expect(items.map(({ vial, held }) => [vial.chance, held])).toEqual([
      [91, 1],
      [18, 9e5],
      [14, 50],
    ]);
    expect(missing.map(({ name }) => name)).toEqual(["Copper Corona"]);
    const late = VIALS.filter(({ chance }) => chance === 2).slice(0, 2);
    expect(
      plan({ [late[0]!.item]: 5, [late[1]!.item]: 6 }, 3, {
        [late[0]!.name]: 0,
        [late[1]!.name]: 0,
      }).items.map(({ vial }) => vial.name)
    ).toEqual([late[1]!.name, late[0]!.name]);
  });

  it("say why there is none", () => {
    expect(plan({ Copper: 1 }, 0)).toMatchObject({
      state: "nothingToDo",
      because: "noAttemptsLeft",
    });
    expect(plan({})).toMatchObject({
      state: "nothingToDo",
      because: "noItemHeld",
    });
    expect(plan({ Copper: 1 }, null)).toMatchObject({ state: "unknown" });
    expect(plan(null)).toMatchObject({ because: "itemsUnread" });
    expect(plan({}, 3, {})).toMatchObject({
      state: "done",
      because: "allFound",
    });
  });
});
