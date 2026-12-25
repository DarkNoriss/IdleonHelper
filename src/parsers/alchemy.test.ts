import { describe, expect, it } from "bun:test";
import type { AlchemyData } from "@/types/alchemy";
import sampleSave from "../../docs/game-data/sample-save.json";
import { parseAlchemy } from "./alchemy";

// Every number is made up.

const list = (length: number, values: Record<number, unknown> = {}) =>
  Array.from({ length }, (_, i) => values[i] ?? 0);

/** A list as the cloud Save has it: an object with number keys. */
const row = (length: number, values: Record<number, unknown> = {}) => ({
  ...list(length, values),
  length,
});

const cauldrons = (
  levels: Record<number, Record<number, unknown>> = {},
  liquids: unknown[] = [10, 20, 30, 40],
  tagsBought = 0
) => [
  row(37, levels[0]),
  row(37, levels[1]),
  row(37, levels[2]),
  row(37, levels[3]),
  row(90, levels[4]),
  row(4),
  row(4, { ...liquids }),
  row(4),
  { length: 0 },
  row(4),
  row(18, { 10: tagsBought }),
];

/** A Save that holds everything, all of it at nothing. */
const full = (): Record<string, unknown> => ({
  CauldronInfo: cauldrons(),
  CauldUpgLVs: list(32),
  CauldronP2W: JSON.stringify([[], [], [0, 0], [], list(48), [0, 0]]),
  OptLacc: list(701, { 384: "", 453: 1 }),
  Atoms: list(15),
  Divinity: list(40),
  AchieveReg: JSON.stringify(list(400)),
  UpgVault: list(90),
  Rift: [0],
  Arcane: list(63),
  ArcadeUpg: JSON.stringify(list(80)),
  Sushi: JSON.stringify([[], [], [], [], [], list(60).fill(-1)]),
  Research: JSON.stringify(list(12).map(() => list(20))),
  Cards1: JSON.stringify(["Copper"]),
  Spelunk: JSON.stringify(list(53).map((_, i) => (i === 50 ? [] : list(50)))),
  FarmUpg: list(100),
  ChestOrder: JSON.stringify(["Copper"]),
  ChestQuantity: [5],
  GreenStacks: [],
  Lv0_0: list(21),
  PTimeAway_0: 100,
  CharacterClass_0: 1,
});

const parse = (
  data: Record<string, unknown> = {},
  companion: unknown = { l: [] }
): AlchemyData => {
  const alchemy = parseAlchemy({ data: { ...full(), ...data }, companion });
  if (alchemy === null) {
    throw new Error("no Alchemy in the Save");
  }
  return alchemy;
};

const without = (key: string): AlchemyData => parse({ [key]: undefined });

const spelunk = (changes: Record<number, Record<number, unknown>>) =>
  JSON.stringify(
    list(53).map((_, i) =>
      i === 50 && !changes[i] ? [] : list(50, changes[i])
    )
  );

const optLacc = (values: Record<number, unknown>) =>
  list(701, { 384: "", 453: 1, ...values });

const UNKNOWN = { least: 0, most: 100 };

describe("levels", () => {
  it("are those of 35 places a cauldron and of the 87 Vials", () => {
    const { bubbleLevels, vialLevels } = parse({
      CauldronInfo: cauldrons({
        0: { 0: 12, 33: 4, 36: 1 },
        3: { 9: 700 },
        4: { 9: 13, 88: 5 },
      }),
    });
    expect(bubbleLevels.map((levels) => levels.length)).toEqual([
      35, 35, 35, 35,
    ]);
    expect(bubbleLevels[0]![0]).toBe(12);
    expect(bubbleLevels[0]![33]).toBe(4);
    expect(bubbleLevels[1]![0]).toBe(0);
    expect(bubbleLevels[3]![9]).toBe(700);
    expect(vialLevels).toHaveLength(87);
    expect(vialLevels[9]).toBe(13);
  });

  it("are unknown, not 0, where the Save lacks them", () => {
    const { bubbleLevels, vialLevels, liquids, tagsBoughtToday } =
      without("CauldronInfo");
    expect(new Set(bubbleLevels.flat())).toEqual(new Set([null]));
    expect(new Set(vialLevels)).toEqual(new Set([null]));
    expect(liquids).toEqual([null, null, null, null]);
    expect(tagsBoughtToday).toBeNull();
  });
});

describe("the Sample Save", () => {
  it("gives every level and liquid, and what it leaves out is unknown", () => {
    const alchemy = parseAlchemy(sampleSave)!;
    expect(alchemy.bubbleLevels.flat()).not.toContain(null);
    expect(alchemy.vialLevels).not.toContain(null);
    expect(alchemy.liquids).not.toContain(null);
    expect(alchemy.buildingSalts).not.toContain(null);
    expect(alchemy).toMatchObject({
      prismaFragments: null,
      prismaticBubbleFlatIndices: null,
      particles: null,
      storage: null,
      uncountedStacks: null,
    });
  });
});

describe("what is held", () => {
  it("is read from its places", () => {
    const alchemy = parse({
      CauldronInfo: cauldrons({}, [7.5, 0, -1, -1], 3),
      OptLacc: optLacc({ 62: 2, 135: 6, 383: 41 }),
      Atoms: list(15, { 4: 9 }),
      Divinity: list(40, { 39: 1234 }),
    });
    expect(alchemy).toMatchObject({
      liquids: [{ amount: 7.5 }, { amount: 0 }, "locked", "locked"],
      tagsBoughtToday: 3,
      particleUpgradesLeft: 6,
      prismaFragments: 41,
      boron: 9,
      particles: 1234,
    });
    expect(alchemy.discounts.tags).toBe(2);
  });

  it("is unknown without the account's options", () => {
    const alchemy = without("OptLacc");
    expect(alchemy).toMatchObject({
      particleUpgradesLeft: null,
      prismaFragments: null,
      prismaticBubbleFlatIndices: null,
    });
    expect(alchemy.discounts.tags).toBeNull();
  });

  it("is nothing at all in a Save without Alchemy", () => {
    expect(parseAlchemy({ data: { Lv0_0: [] }, companion: null })).toBeNull();
    expect(parseAlchemy(null)).toBeNull();
  });
});

describe("the storage", () => {
  const CHEST = {
    ChestOrder: JSON.stringify(["Copper", "Bug1", "Copper", "Fish1", "Soul1"]),
    ChestQuantity: [12e6, 5, 3, 1e7, 9_999_999],
  };

  it("adds up the slots of an item", () => {
    expect(parse(CHEST).storage).toMatchObject({
      Copper: 12_000_003,
      Bug1: 5,
      Fish1: 1e7,
      Soul1: 9_999_999,
    });
    expect(without("ChestQuantity").storage).toBeNull();
  });

  it("has the items that a feature keeps in its own field", () => {
    const { storage } = parse({
      ...CHEST,
      Sailing: [[], list(30, { 9: 91, 28: 92 })],
      Gaming: [1e30],
      Ninja: JSON.stringify([...list(102), [0, 41]]),
      FarmCrop: JSON.stringify({ 4: 51, 99: 52 }),
      Summon: JSON.stringify([[], [], [61, 0, 0, 0, 62]]),
      Spelunk: JSON.stringify([...list(19), [71, 72]]),
    });
    expect(storage).toMatchObject({
      SailTr9: 91,
      SailTr28: 92,
      Bits: 1e30,
      W6item0: 41,
      W6item1: 51,
      W6item5: 52,
      W6item6: 61,
      W6item10: 62,
      W7item0: 71,
      W7item1: 72,
      W7item2: null,
    });
    expect(storage).not.toHaveProperty("Iron");
  });

  it("names the big stacks the game has not counted", () => {
    expect(
      parse({ ...CHEST, GreenStacks: ["Copper"] }).uncountedStacks
    ).toEqual(["Fish1"]);
    expect(parse({ ...CHEST, GreenStacks: undefined }).uncountedStacks).toBe(
      null
    );
  });
});

describe("the salts of the next Building levels", () => {
  it("are those of the dearest one, by salt", () => {
    // All at level 9 without Cost Cruncher's part: Salt Lick takes 20 a level
    // of salt 2, and so on. The Cruncher itself is at 0.
    const levels = list(27).map((_, i) => (i === 5 ? 0 : 9));
    const { buildingSalts } = parse({
      CogO: JSON.stringify(["Blank"]),
      Tower: JSON.stringify([...levels, ...list(60)]),
    });
    expect(buildingSalts).toEqual([60, 250, 300, 120, 140, 200]);
  });

  it("are unknown without the Buildings", () => {
    expect(parse().buildingSalts).toEqual(Array(6).fill(null));
  });
});

describe("Prisma bubbles", () => {
  it("are named by cauldron and place", () => {
    const { prismaticBubbleFlatIndices } = parse({
      OptLacc: optLacc({ 384: "0c9,_16,a3,b0," }),
    });
    expect([...prismaticBubbleFlatIndices!]).toEqual([114, 16, 38, 70]);
  });

  it("are none in a field never written", () => {
    expect(
      parse({ OptLacc: optLacc({ 384: 0 }) }).prismaticBubbleFlatIndices?.size
    ).toBe(0);
  });
});

describe("the multiplier of Prisma bubbles", () => {
  const multiplier = (data: Record<string, unknown>, companion?: unknown) =>
    parse(data, companion).prismaMultiplier;

  it("is 2 with nothing", () => {
    expect(multiplier({})).toMatchObject({ value: 2, most: 2, missing: [] });
  });

  it("adds the percent of every source", () => {
    const { value, breakdown } = multiplier(
      {
        Arcane: list(63, { 45: 20 }),
        ArcadeUpg: JSON.stringify(list(80, { 54: 100 })),
        Sushi: JSON.stringify([
          [],
          [],
          [],
          [],
          [],
          list(60).map((_, i) => (i < 24 ? 0 : -1)),
        ]),
        Research: JSON.stringify(
          list(12).map((_, i) => list(20, i === 7 ? { 9: 37 } : {}))
        ),
        Cards1: JSON.stringify(["Trophy23"]),
        CauldronP2W: JSON.stringify([[], [], [], [], [9, 3, 9, 4, 9, 2, 3, 0]]),
        FarmUpg: list(100, { 68: 1000 }),
        Spelunk: spelunk({ 9: { 28: 25 }, 18: { 36: 2 } }),
      },
      { l: ["88,0,0,0,0"] }
    );
    expect(breakdown).toEqual({
      tesseract: 20,
      arcade: 5,
      sushi: 1,
      jellyOperator: 1,
      trophy: 10,
      palette: 3,
      etherealSigils: 0.4,
      exoticMarket: 1,
      legendTalent: 6,
      companion: 50,
    });
    expect(value).toBeCloseTo(2.974, 9);
  });

  it("stops at 5", () => {
    expect(multiplier({ Arcane: list(63, { 45: 900 }) }).value).toBe(5);
    expect(multiplier({ Arcane: list(63, { 45: 250 }) }).value).toBe(4.5);
  });

  it("counts an arcade level of 101 twice and one of 102 six times", () => {
    const arcade = (level: number, companions: string[] = []) =>
      multiplier(
        { ArcadeUpg: JSON.stringify(list(80, { 54: level })) },
        { l: companions }
      ).breakdown.arcade;
    // 10 x 101 / 201 and 10 x 102 / 202
    expect(arcade(101)).toBeCloseTo(10.049_75, 5);
    expect(arcade(102)).toBeCloseTo(30.297_03, 5);
    expect(arcade(102, ["178,0,0,0,0"])).toBeCloseTo(35.346_53, 5);
    expect(arcade(102, ["178,0,0,0,1"])).toBeCloseTo(40.396_04, 5);
    expect(arcade(100, ["27,0,0,0,0"])).toBe(10);
  });

  it("counts the exotic market twice when Spelunking doubled it", () => {
    const market = (doubled: number[]) =>
      multiplier({
        FarmUpg: list(100, { 68: 1000 }),
        Spelunk: JSON.stringify(
          list(53).map((_, i) => (i === 50 ? doubled : list(50)))
        ),
      }).breakdown.exoticMarket;
    expect(market([3, 47])).toBe(1);
    expect(market([3, 48])).toBe(2);
  });

  it("raises the palette by all three of its factors", () => {
    // 3 x 1.5 with legend talent 10 at 2, x4 with 2 there, x1.5
    expect(
      multiplier({
        Spelunk: spelunk({
          0: { 8: 1 },
          9: { 28: 25 },
          18: { 10: 2 },
          49: { 28: 2 },
        }),
      }).breakdown.palette
    ).toBe(27);
  });

  it("gives 75 for an upgraded companion 88", () => {
    expect(multiplier({}, { l: ["88,0,0,0,1"] }).value).toBe(2.75);
  });

  it("is only a least number while a source is unknown", () => {
    expect(multiplier({ Arcane: undefined, FarmUpg: undefined })).toMatchObject(
      {
        value: 2,
        most: 5,
        missing: ["tesseract", "exoticMarket"],
        breakdown: { tesseract: null, exoticMarket: null, trophy: 0 },
      }
    );
    expect(multiplier({}, null).missing).toEqual(["companion"]);
  });
});

describe("what makes Bubbles cheaper", () => {
  /** Orange Bargain at 12 is 20%, Warriors Rule at 50 x2, Multorange at 30
   *  x1.7. */
  const ORANGE = { 0: { 1: 50, 14: 12, 16: 30 } };

  it("is nothing without any of it", () => {
    const none = { least: 0, most: 0 };
    expect(parse().discounts).toEqual({
      bargain: [none, none, none, none],
      costBoost: [none, none, none, none],
      barleyBrew: none,
      undevelopedCosts: none,
      tags: 0,
      achievement: false,
    });
  });

  it("is a Bargain raised by its cauldron, and by its class when played", () => {
    const orange = (character: Record<string, unknown>) =>
      parse({ CauldronInfo: cauldrons(ORANGE), ...character }).discounts
        .bargain[0]!;
    const mage = orange({ CharacterClass_0: 30 });
    expect(mage.least).toBeCloseTo(34, 9);
    expect(mage.most).toBeCloseTo(34, 9);
    const warrior = orange({ CharacterClass_0: 7 });
    expect(warrior.least).toBeCloseTo(68, 9);
    expect(warrior.most).toBeCloseTo(68, 9);
    const unknown = orange({ CharacterClass_0: undefined });
    expect(unknown.least).toBeCloseTo(34, 9);
    expect(unknown.most).toBeCloseTo(68, 9);
  });

  it("is a Yellow Bargain that nothing but prisma raises", () => {
    const yellow = parse({
      CauldronInfo: cauldrons({ 3: { 14: 12 } }),
      OptLacc: optLacc({ 384: "c14," }),
    }).discounts.bargain[3]!;
    expect(yellow.least).toBeCloseTo(40, 9);
    expect(yellow.most).toBeCloseTo(40, 9);
  });

  it("is the Cost Boost of each cauldron", () => {
    expect(
      parse({ CauldUpgLVs: list(32, { 2: 50, 14: 100, 18: 100 }) }).discounts
        .costBoost
    ).toEqual([
      { least: 30, most: 30 },
      { least: 0, most: 0 },
      { least: 0, most: 0 },
      { least: 45, most: 45 },
    ]);
  });

  it("is Barley Brew once or twice, as the lab bonus is not in the Save", () => {
    const brew = (data: Record<string, unknown>) =>
      parse({
        CauldronInfo: cauldrons({ 4: { 9: 10, 0: 13, 1: 13, 41: 13 } }),
        ...data,
      }).discounts.barleyBrew;
    expect(brew({})).toEqual({ least: 10, most: 20 });
    // Two Vials at 13 that count, from Rift level 35
    const mastered = brew({ Rift: [35] });
    expect(mastered.least).toBeCloseTo(10.4, 9);
    expect(mastered.most).toBeCloseTo(20.8, 9);
    const vault = brew({ UpgVault: list(90, { 42: 3 }) });
    expect(vault.least).toBeCloseTo(13, 9);
    expect(vault.most).toBeCloseTo(26, 9);
    expect(brew({ OptLacc: optLacc({ 453: 20 }) }).most).toBe(100);
  });

  it("is the achievement and Undeveloped Costs", () => {
    const { discounts } = parse({
      AchieveReg: JSON.stringify(list(400, { 108: -1 })),
      CauldronInfo: cauldrons({ 3: { 6: 70 } }),
    });
    expect(discounts.achievement).toBe(true);
    expect(discounts.undevelopedCosts).toEqual({ least: 20, most: 20 });
  });

  it("is unknown, not nothing, where the Save lacks it", () => {
    const unread = parse({
      CauldronInfo: undefined,
      CauldUpgLVs: undefined,
      AchieveReg: undefined,
    }).discounts;
    expect(unread).toMatchObject({
      bargain: [UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN],
      costBoost: [UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN],
      barleyBrew: UNKNOWN,
      undevelopedCosts: UNKNOWN,
      achievement: null,
    });
  });
});

describe("the levels an upgrade adds", () => {
  it("come from Laaarrrryyyy, more in a Prisma bubble", () => {
    const levels = { CauldronInfo: cauldrons({ 3: { 9: 100 } }) };
    expect(parse(levels).extraLevels).toEqual({ least: 60, most: 60 });
    expect(
      parse({ ...levels, OptLacc: optLacc({ 384: "c9," }) }).extraLevels
    ).toEqual({ least: 120, most: 120 });
    expect(parse({ ...levels, OptLacc: undefined }).extraLevels).toMatchObject({
      least: 60,
      most: 120,
    });
  });
});
