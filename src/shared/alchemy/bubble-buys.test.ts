import { describe, expect, it } from "bun:test";
import type { AlchemyData, Range } from "@/types/alchemy";
import {
  type BuyWishes,
  DEFAULT_BUY_WISHES,
  type MaterialStock,
  materialStockOf,
  planMaterialUpgrades,
} from "./bubble-buys";
import { levelsOf, placeOf } from "./testing/bubble-levels";

const known = (percent: number): Range => ({ least: percent, most: percent });
const NO_DISCOUNT = {
  bargain: [known(0), known(0), known(0), known(0)],
  costBoost: [known(0), known(0), known(0), known(0)],
  barleyBrew: known(0),
  undevelopedCosts: known(0),
  tags: 0,
  achievement: false,
};

/** Plenty of every material, no lasting discount, and liquids 2 and 3 for one
 *  set of tags alone: 15 of each. */
const stock = (
  found: Record<string, number>,
  more: Partial<MaterialStock> = {}
): MaterialStock => ({
  levels: levelsOf(found),
  extraLevels: known(0),
  discounts: NO_DISCOUNT,
  tagsBoughtToday: 0,
  liquids: [1e6, 40, 40, 1e6],
  storage: {
    CraftMat8: 1e12,
    CraftMat14: 1e12,
    Soul4: 1e12,
    Refinery2: 1e12,
    W6item1: 1e12,
    Bits: 1e12,
  },
  uncountedStacks: [],
  buildingSalts: [0, 0, 0, 0, 0, 0],
  particleLiquids: [0, 0, 0, 0],
  vialPrices: {},
  ...more,
});

const plan = (from: MaterialStock, wishes: Partial<BuyWishes> = {}) =>
  planMaterialUpgrades(from, { ...DEFAULT_BUY_WISHES, goals: [], ...wishes });
const names = (...input: Parameters<typeof plan>) =>
  plan(...input).upgrades.map(({ bubble }) => bubble.name);
/** Why the only Bubble found is not bought. */
const why = (...input: Parameters<typeof plan>) => {
  const { upgrades, notBought } = plan(...input);
  expect(upgrades).toEqual([]);
  return notBought[0]?.why;
};
const goal = (name: string, level: number) => [
  { flatIndex: placeOf(name), level },
];

const TAGS = (tags: number | null) => ({
  discounts: { ...NO_DISCOUNT, tags },
});

describe("the price of a normal upgrade", () => {
  // Without a discount its price passes 1e9 at level 128 (#633).
  it("must be under 100M at 90% off, before the limit of 1e9", () => {
    expect(names(stock({ "Bappity Boopity": 127 }))).toEqual([
      "Bappity Boopity",
    ]);
    expect(why(stock({ "Bappity Boopity": 128 }))).toBe("particlesOnly");
    // At its limit of 1e9, a tenth of it would be 100M and look allowed.
    expect(why(stock({ "Bappity Boopity": 400 }))).toBe("particlesOnly");
  });

  it("is not lifted by a goal, a big stock or a setting", () => {
    expect(
      why(stock({ "Bappity Boopity": 128 }, { storage: { CraftMat8: 1e18 } }), {
        goals: goal("Bappity Boopity", 900),
        mostOfHeld: 100,
        stopAt: 100,
      })
    ).toBe("particlesOnly");
  });

  it("stops a Bubble for good that never takes a Particle upgrade", () => {
    expect(why(stock({ "Farquad Force": 400 }))).toBe("tooDearForGood");
    expect(why(stock({ "Spear Powah": 40 }))).toBe("tooDearForGood");
    expect(names(stock({ "Farquad Force": 5 }))).toEqual(["Farquad Force"]);
  });

  it("is unknown while the discounts decide it", () => {
    const discounts = { ...NO_DISCOUNT, barleyBrew: { least: 0, most: 50 } };
    expect(why(stock({ "Bappity Boopity": 128 }, { discounts }))).toBe(
      "unknown"
    );
  });
});

describe("the Bargain Tags", () => {
  it("are a set of eight for each upgrade, dearer with each bought today", () => {
    const { upgrades, stopped } = plan(
      stock({ "Bappity Boopity": 90 }, { liquids: [1e6, 180, 180, 1e6] })
    );
    expect(upgrades).toMatchObject([
      { level: 90, tags: 8, tagsPrice: 15 },
      { level: 91, tags: 8, tagsPrice: 65 },
    ]);
    // The third set takes 257.
    expect(stopped).toBe("liquidForParticles");
    expect(
      plan(stock({ "Bappity Boopity": 90 }, { tagsBoughtToday: 8 })).upgrades
    ).toEqual([]);
  });

  it("count those held, once", () => {
    const from = { ...TAGS(5), liquids: [1e6, 60, 60, 1e6] };
    // Three at 1 each, then eight that take 2, 2, 2, 3, 3, 4, 5 and 6.
    expect(plan(stock({ "Bappity Boopity": 90 }, from)).upgrades).toMatchObject(
      [
        { tags: 3, tagsPrice: 3 },
        { tags: 8, tagsPrice: 27 },
      ]
    );
    expect(
      plan(stock({ "Bappity Boopity": 90 }, TAGS(9))).upgrades[0]
    ).toMatchObject({ tags: 0, tagsPrice: 0 });
  });

  it("are not bought for a Bubble whose price they do not lower", () => {
    // Grind Time takes 50 of liquid 1 and 25 of liquid 2, and no material.
    const wishes = { goals: goal("Grind Time", 6) };
    const from = stock({ "Grind Time": 1 }, { particleLiquids: [0, 5, 5, 0] });
    const grind = {
      level: 1,
      tags: 0,
      tagsPrice: 0,
      noTags: "lowerNothing",
      material: null,
      liquids: [
        { liquid: 0, amount: 50 },
        { liquid: 1, amount: 25 },
      ],
    };
    const { upgrades, notBought } = plan(from, wishes);
    expect(upgrades).toMatchObject([grind]);
    // 15 of liquid 2 are left, and the next takes 25.
    expect(notBought).toMatchObject([{ why: "tooLittleLiquid" }]);
    // Nor does it wait for tags that cost too much or are not known.
    for (const tagsBoughtToday of [40, null]) {
      expect(plan({ ...from, tagsBoughtToday }, wishes).upgrades).toMatchObject(
        [grind]
      );
    }
    // The other limits hold.
    expect(
      plan({ ...from, particleLiquids: [0, 16, 0, 0] }, wishes)
    ).toMatchObject({
      upgrades: [],
      notBought: [{ why: "liquidForParticles" }],
    });
  });

  it("are not bought at the least price there is", () => {
    // 3 of its material at level 0, and 1 with all lasting discounts
    const discounts = {
      ...NO_DISCOUNT,
      bargain: [known(100), known(100), known(100), known(100)],
    };
    expect(
      plan(stock({ Carpenter: 1 }, { discounts })).upgrades[0]
    ).toMatchObject({
      tags: 0,
      noTags: "lowerNothing",
      material: { amount: 1 },
    });
  });

  it("need liquid 3", () => {
    const from = {
      ...TAGS(8),
      liquids: [1e6, 40, "locked", "locked"] as const,
    };
    expect(plan(stock({ "Bappity Boopity": 90 }, from))).toEqual({
      upgrades: [],
      stopped: "noLiquid3",
      notBought: [],
      left: from.liquids,
    });
  });
});

describe("the liquid", () => {
  it("stays for the next day's Particle upgrades, of liquid 2 and 3", () => {
    const left = (particleLiquids: number[]) =>
      plan(stock({ "Bappity Boopity": 90 }, { particleLiquids }));
    // 40 less 15 for the tags
    expect(left([1e9, 25, 25, 1e9]).upgrades).toHaveLength(1);
    for (const day of [
      [0, 26, 0, 0],
      [0, 0, 26, 0],
    ]) {
      expect(left(day)).toMatchObject({
        upgrades: [],
        stopped: "liquidForParticles",
      });
    }
  });

  it("counts what the Bubble itself takes", () => {
    // Shimmeron takes 4 of liquid 3 at level 10.
    const day = (three: number) =>
      stock({ Shimmeron: 10 }, { particleLiquids: [0, 0, three, 0] });
    expect(names(day(21))).toEqual(["Shimmeron"]);
    expect(why(day(22))).toBe("liquidForParticles");
    // 9 of liquid 1 at level 90
    const one = (amount: number) =>
      stock({ "Bappity Boopity": 90 }, { liquids: [amount, 40, 40, 0] });
    expect(names(one(9))).toHaveLength(1);
    expect(why(one(8))).toBe("tooLittleLiquid");
  });
});

describe("the material", () => {
  const amount = plan(stock({ Shimmeron: 10 })).upgrades[0]!.material!.amount;
  const held = (of: number, more: Partial<MaterialStock> = {}) =>
    stock({ Shimmeron: 10 }, { storage: { CraftMat14: of }, ...more });

  it("is taken to a tenth of what is held at the most, or as set", () => {
    expect(names(held(10 * amount))).toEqual(["Shimmeron"]);
    expect(why(held(10 * amount - 1))).toBe("tooMuchOfHeld");
    expect(names(held(2 * amount), { mostOfHeld: 50 })).toEqual(["Shimmeron"]);
  });

  it("is never taken from what the player keeps", () => {
    const keep = (kept: number) => ({ keep: { CraftMat14: kept } });
    expect(names(held(10 * amount), keep(9 * amount))).toEqual(["Shimmeron"]);
    expect(why(held(10 * amount), keep(9 * amount + 1))).toBe(
      "tooLittleMaterial"
    );
    expect(why(stock({ Shimmeron: 10 }, { storage: {} }))).toBe(
      "tooLittleMaterial"
    );
  });

  it("is never taken from the salts of the next Building level", () => {
    const salts = (second: number | null) =>
      stock(
        { Carpenter: 10 },
        {
          storage: { Refinery2: 1e6 },
          buildingSalts: [0, second, 0, 0, 0, 0],
        }
      );
    expect(names(salts(1000))).toEqual(["Carpenter"]);
    expect(why(salts(1e6))).toBe("tooLittleMaterial");
    expect(why(salts(null))).toBe("unknown");
  });

  it("waits for a Vial that wants it, but for a price of a tenth of the Vial's", () => {
    const vial = (price: number) =>
      stock({ Shimmeron: 10 }, { vialPrices: { CraftMat14: price } });
    expect(names(vial(10 * amount))).toEqual(["Shimmeron"]);
    expect(why(vial(10 * amount - 1))).toBe("keptForVial");
  });

  it("is never taken from a stack the game has not counted yet", () => {
    expect(why(held(1e7, { uncountedStacks: ["CraftMat14"] }))).toBe(
      "stackNotCounted"
    );
    expect(why(held(1e7, { uncountedStacks: null }))).toBe("unknown");
    expect(names(held(9_999_999, { uncountedStacks: null }))).toEqual([
      "Shimmeron",
    ]);
  });
});

describe("which Bubble comes next", () => {
  it("is the first of the Bubble order that may be bought", () => {
    // The first gains more, and is past 100M.
    const found = { "Bappity Boopity": 128, "Orange Bargain": 80 };
    expect(names(stock(found))).toEqual(["Orange Bargain"]);
    const lowStorage = { storage: { CraftMat8: 1e12, Soul4: 0 } };
    expect(plan(stock(found, lowStorage))).toMatchObject({
      upgrades: [],
      stopped: null,
      notBought: [
        { bubble: { name: "Bappity Boopity" }, why: "particlesOnly" },
        { bubble: { name: "Orange Bargain" }, why: "tooLittleMaterial" },
      ],
    });
  });

  it("stops at 90% of the highest value, or as set, but for a goal", () => {
    // 40 x lv / (lv + 12): 90% at level 108
    expect(names(stock({ "Orange Bargain": 107 }))).toHaveLength(1);
    const done = stock({ "Orange Bargain": 108 });
    expect(why(done)).toBe("highEnough");
    expect(names(done, { stopAt: 95 })).toHaveLength(1);
    expect(names(done, { goals: goal("Orange Bargain", 109) })).toHaveLength(1);
  });
});

describe("what the Save does not prove", () => {
  it("is not bought on", () => {
    const from = { "Bappity Boopity": 90 };
    for (const more of [
      TAGS(null),
      { tagsBoughtToday: null },
      { particleLiquids: null },
      { liquids: [1e6, 40, null, 1e6] },
    ]) {
      expect(plan(stock(from, more))).toMatchObject({
        upgrades: [],
        stopped: "unknown",
      });
    }
    expect(why(stock(from, { storage: null }))).toBe("unknown");
    expect(why(stock(from, { storage: { CraftMat8: null } }))).toBe("unknown");
  });
});

describe("the stock of a Save", () => {
  it("knows a locked liquid from an empty one", () => {
    const alchemy = {
      bubbleLevels: [[], [], [], []],
      liquids: [{ amount: 7.5 }, { amount: 0 }, "locked", null],
      extraLevels: known(0),
      discounts: NO_DISCOUNT,
      particles: 0,
      boron: 0,
      particleUpgradesLeft: 0,
      vialLevels: [],
    } as unknown as AlchemyData;
    expect(materialStockOf(alchemy, null, DEFAULT_BUY_WISHES)).toMatchObject({
      liquids: [7.5, 0, "locked", null],
      particleLiquids: [0, 0, 0, 0],
    });
  });
});
