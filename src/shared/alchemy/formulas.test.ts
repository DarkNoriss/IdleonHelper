import { describe, expect, it } from "bun:test";
import type { BubbleDiscounts, Range } from "@/types/alchemy";
import { BUBBLES, type Bubble } from "./bubbles";
import {
  bonusValue,
  costBoostPercent,
  type KnownDiscounts,
  levelsOfUpgrade,
  liquidCosts,
  materialCost,
  materialCostRange,
  particlePrice,
  prismaMultiplier,
  tagsPrice,
  vialPrice,
} from "./formulas";
import { VIALS } from "./vials";

// The expected numbers are from the tables of #633, read in the game's code.

const bubble = (name: string): Bubble => {
  const found = BUBBLES.find((one) => one.name === name);
  if (!found) {
    throw new Error(`no Bubble ${name}`);
  }
  return found;
};

const NONE: KnownDiscounts = {
  bargain: 0,
  costBoost: 0,
  allBubbles: 0,
  tags: 0,
  achievement: false,
};
/** Each at the limit the game sets. */
const ALL: KnownDiscounts = {
  bargain: 100,
  costBoost: 100,
  allBubbles: 100,
  tags: 20,
  achievement: true,
};

describe("the Bubbles", () => {
  it("are 133, with Royal Riches as the last of Power", () => {
    expect(BUBBLES).toHaveLength(133);
    expect(bubble("Royal Riches")).toMatchObject({
      cauldron: "power",
      indexInCauldron: 33,
      flatIndex: 33,
      curve: "decay",
      x1: 20,
      x2: 40,
      material: { item: "w7B2", base: 10_000 },
      liquids: [{ liquid: 3, base: 20 }],
    });
  });

  it("have 21 active ones", () => {
    expect(BUBBLES.filter(({ active }) => active)).toHaveLength(21);
  });

  it("have one that is paid in two liquids and nothing else", () => {
    expect(BUBBLES.filter(({ material }) => material === null)).toEqual([
      bubble("Grind Time"),
    ]);
    expect(liquidCosts(bubble("Grind Time"), 0)).toEqual([
      { liquid: 0, amount: 50 },
      { liquid: 1, amount: 25 },
    ]);
  });
});

describe("what a level gives", () => {
  it("nears its limit for most Bubbles", () => {
    // 90% at 9 times x2, 99% at 99 times.
    const shimmeron = bubble("Shimmeron");
    expect(bonusValue(shimmeron, 0)).toBe(0);
    expect(bonusValue(shimmeron, 360)).toBeCloseTo(72, 9);
    expect(bonusValue(shimmeron, 3960)).toBeCloseTo(79.2, 9);
  });

  it("starts at 1 for one that multiplies", () => {
    expect(bonusValue(bubble("Multorange"), 0)).toBe(1);
    expect(bonusValue(bubble("Multorange"), 30)).toBeCloseTo(1.7, 9);
  });

  it("rises straight to level 50,000 for some, then ever slower", () => {
    const roid = bubble("Roid Ragin");
    expect(bonusValue(roid, 50_000)).toBe(50_000);
    expect(bonusValue(roid, 200_000)).toBe(75_000);
  });

  it("has no limit for the rest", () => {
    expect(bonusValue(bubble("Call Me Bob"), 100)).toBe(275);
  });

  it("is multiplied by 2 to 5 in a Prisma bubble", () => {
    expect(prismaMultiplier(0)).toBe(2);
    expect(prismaMultiplier(150)).toBe(3.5);
    expect(prismaMultiplier(900)).toBe(5);
  });
});

describe("what an upgrade takes", () => {
  it.each([
    // place, base, 1e8 and 1e9 without a discount, the same with all of them
    ["Roid Ragin", 162, 198, 346, 389],
    ["Bappity Boopity", 99, 128, 263, 304],
    ["Purple Bargain", 80, 107, 235, 275],
    ["Multorange", 64, 80, 151, 173],
    ["Double Pagey", 46, 61, 126, 147],
  ])("%s reaches 1e8 and 1e9 at the known levels", (name, a, b, c, d) => {
    const reaches = (cost: number, discounts: KnownDiscounts) => {
      let level = 0;
      while (materialCost(bubble(name), level, discounts) < cost) {
        level++;
      }
      return level;
    };
    expect([
      reaches(1e8, NONE),
      reaches(1e9, NONE),
      reaches(1e8, ALL),
      reaches(1e9, ALL),
    ]).toEqual([a, b, c, d]);
  });

  it("is never under 1 nor over 1e9 of a material", () => {
    expect(materialCost(bubble("Roid Ragin"), 0, ALL)).toBe(1);
    expect(materialCost(bubble("Roid Ragin"), 5000, ALL)).toBe(1e9);
  });

  it("doubles with each level in Bits, past 1e9 and by few discounts", () => {
    const spear = bubble("Spear Powah");
    expect(materialCost(spear, 20, NONE)).toBe(10_485_760_000);
    expect(
      materialCost(spear, 1, { ...ALL, tags: 1, achievement: false })
    ).toBe(15_000);
  });

  it("is one liquid more every 20 levels", () => {
    expect(liquidCosts(bubble("Multorange"), 19)).toEqual([
      { liquid: 2, amount: 3 },
    ]);
    expect(liquidCosts(bubble("Multorange"), 40)).toEqual([
      { liquid: 2, amount: 5 },
    ]);
  });

  it("is 30% off at level 50 of the Cost Boost", () => {
    expect(costBoostPercent(0)).toBe(0);
    expect(costBoostPercent(50)).toBe(30);
    expect(costBoostPercent(100)).toBe(45);
  });
});

describe("Bargain Tags", () => {
  it("take more with each bought that day", () => {
    // Four sets of eight on one day (#643)
    expect([0, 8, 16, 24].map((bought) => tagsPrice(8, bought))).toEqual([
      15, 65, 257, 1034,
    ]);
    expect(tagsPrice(0, 8)).toBe(0);
  });
});

describe("a price the Save proves only in part", () => {
  const known = (percent: number): Range => ({ least: percent, most: percent });
  const discounts: BubbleDiscounts = {
    bargain: [known(0), known(0), known(0), known(0)],
    costBoost: [known(0), known(0), known(0), known(0)],
    barleyBrew: known(0),
    undevelopedCosts: known(0),
    tags: 0,
    achievement: false,
  };

  it("is one number when all is known", () => {
    expect(
      materialCostRange(bubble("Double Pagey"), 0, {
        ...discounts,
        bargain: [known(50), known(0), known(0), known(0)],
      })
    ).toEqual({ least: 2000, most: 2000 });
  });

  it("lies between the most and the least discount", () => {
    expect(
      materialCostRange(bubble("Double Pagey"), 0, {
        ...discounts,
        barleyBrew: { least: 10, most: 20 },
        undevelopedCosts: known(30),
      })
    ).toEqual({ least: 2000, most: 2400 });
  });

  it("takes unread tags as none to nine and more", () => {
    expect(
      materialCostRange(bubble("Double Pagey"), 0, { ...discounts, tags: null })
    ).toEqual({ least: 400, most: 4000 });
  });

  it("is known for a late Bubble, whatever the discounts are", () => {
    expect(
      materialCostRange(bubble("Double Pagey"), 200, {
        ...discounts,
        barleyBrew: { least: 0, most: 100 },
        tags: null,
        achievement: null,
      })
    ).toEqual({ least: 1e9, most: 1e9 });
  });
});

describe("a Particle upgrade", () => {
  it.each([
    [0, 100],
    [4, 584],
    [9, 1423],
    [14, 2597],
    [15, 2881],
    [19, 4213],
    [24, 6408],
    [26, 7485],
    [30, 10_054],
    [31, 10_794],
    [32, 11_576],
    [33, 12_404],
  ])("costs by place %i of the cauldron", (place, particles) => {
    expect(particlePrice(BUBBLES[place]!, 1e9)).toBe(particles);
  });

  it("needs a cost of 1e8", () => {
    expect(particlePrice(bubble("Roid Ragin"), 1e8)).toBe(10);
    expect(particlePrice(bubble("Roid Ragin"), 1e8 - 1)).toBeNull();
  });

  it("is never there for 15 Bubbles", () => {
    const never = BUBBLES.filter((one) => particlePrice(one, 1e9) === null);
    const places = (cauldron: Bubble["cauldron"]) =>
      never
        .filter((one) => one.cauldron === cauldron)
        .map((one) => one.indexInCauldron);
    expect(places("power")).toEqual([20, 25, 27, 29]);
    expect(places("quicc")).toEqual([20, 25, 27, 29]);
    expect(places("highIq")).toEqual([20, 25, 26, 28, 29]);
    expect(places("kazam")).toEqual([8, 20, 27, 28]);
  });
});

describe("the levels of one upgrade", () => {
  it("are one more with the chance past the last 100", () => {
    expect(levelsOfUpgrade(60, "normal")).toEqual({
      sure: 1,
      lucky: 2,
      chance: 0.59,
    });
    expect(levelsOfUpgrade(230, "normal")).toEqual({
      sure: 3,
      lucky: 4,
      chance: 0.29,
    });
  });

  it("differ between the two ways only at a whole 100", () => {
    expect(levelsOfUpgrade(230, "particle").sure).toBe(3);
    expect(levelsOfUpgrade(200, "normal")).toMatchObject({
      sure: 2,
      chance: 0,
    });
    expect(levelsOfUpgrade(200, "particle")).toMatchObject({
      sure: 3,
      chance: 0,
    });
  });

  it("are 1 without the Bubble that adds some", () => {
    expect(levelsOfUpgrade(0, "normal").sure).toBe(1);
    expect(levelsOfUpgrade(0, "particle").sure).toBe(1);
  });
});

describe("the Vials", () => {
  it("are 87, two of them with a limit", () => {
    expect(VIALS).toHaveLength(87);
    expect(
      VIALS.filter(({ curve }) => curve === "decay").map(({ vial }) => vial)
    ).toEqual([18, 48]);
    expect(VIALS[9]).toMatchObject({
      name: "Barley Brew",
      item: "IronBar",
      effect: "AlchBubbleCost",
    });
  });

  it("take 1,131,663,601 of the material and 234 of the liquid in all", () => {
    const prices = Array.from({ length: 12 }, (_, i) => vialPrice(i + 1)!);
    const sum = (key: "material" | "liquid") =>
      prices.reduce((all, price) => all + price[key], 0);
    expect(sum("material")).toBe(1_131_663_601);
    expect(sum("liquid")).toBe(234);
  });

  it("have no price before they are found and at the highest level", () => {
    expect(vialPrice(0)).toBeNull();
    expect(vialPrice(13)).toBeNull();
  });
});
