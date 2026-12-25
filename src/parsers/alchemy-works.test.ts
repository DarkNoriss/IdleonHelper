import { describe, expect, it } from "bun:test";
import type { AlchemyData, SavedLiquid } from "@/types/alchemy";
import { parseAlchemy } from "./alchemy";

// Every number is made up. What comes out was worked out by hand from the
// formulas of docs/game-data/alchemy.md.

type Changes = Record<number, unknown>;

const list = (length: number, values: Changes = {}) =>
  Array.from({ length }, (_, i) => values[i] ?? 0);

/** Rows of a JSON list, each of them zeros but for its changes. */
const rows = (
  count: number,
  length: number,
  changes: Record<number, Changes | string> = {}
) =>
  JSON.stringify(
    list(count).map((_, i) => {
      const change = changes[i];
      return typeof change === "string" ? change : list(length, change);
    })
  );

const cauldrons = ({
  levels = {},
  progress = {},
  liquids = {},
}: {
  /** By cauldron; 4 are the Vials. */
  levels?: Record<number, Changes>;
  progress?: Changes;
  liquids?: Changes;
} = {}) => [
  ...[0, 1, 2, 3].map((c) => ({ ...list(37, levels[c]) })),
  { ...list(90, levels[4]) },
  { ...list(4, progress) },
  { 0: 5, 1: -1, 2: -1, 3: -1, ...liquids },
  { ...list(5) },
  {},
  { ...list(4) },
  { ...list(18) },
];

/** No Sigil found yet. */
const noSigils: Changes = Object.fromEntries(
  Array.from({ length: 24 }, (_, s) => [2 * s + 1, -1])
);

const payToWin = (changes: Record<number, Changes> = {}) =>
  JSON.stringify(
    [12, 8, 2, 2, 48, 2].map((length, group) =>
      list(
        length,
        group === 4 ? { ...noSigils, ...changes[4] } : changes[group]
      )
    )
  );

const options = (changes: Changes = {}) =>
  list(701, { 32: "0000", 384: "", 453: 1, ...changes });

const skills = (alchemy: number, lab = 0) => list(21, { 5: alchemy, 12: lab });

/** A Save of two characters that holds everything, most of it at nothing. */
const full = (): Record<string, unknown> => ({
  CauldronInfo: cauldrons(),
  CauldUpgLVs: list(32),
  CauldUpgXPs: list(32),
  CauldronP2W: payToWin(),
  CauldronJobs1: [-1, -1],
  OptLacc: options(),
  GemItemsPurchased: JSON.stringify(list(200)),
  AchieveReg: JSON.stringify(list(400)),
  UpgVault: list(90),
  Rift: [0],
  ArcadeUpg: JSON.stringify(list(80)),
  Sushi: JSON.stringify([[], [], [], [], [], list(60).fill(-1)]),
  Research: rows(12, 240),
  Spelunk: rows(53, 50),
  Ninja: JSON.stringify(
    list(103).map((_, i) => (i === 102 ? list(10, { 9: "" }) : []))
  ),
  Lab: rows(15, 40),
  Dream: list(20),
  Lv0_0: skills(23),
  Lv0_1: skills(48),
  PTimeAway_0: 100,
  PTimeAway_1: 200,
  Money_0: 7,
  Money_1: 9000,
});

const parse = (data: Record<string, unknown> = {}): AlchemyData => {
  const alchemy = parseAlchemy({
    data: { ...full(), ...data },
    companion: { l: [] },
  });
  if (alchemy === null) {
    throw new Error("no Alchemy in the Save");
  }
  return alchemy;
};

const without = (...keys: string[]): AlchemyData =>
  parse(Object.fromEntries(keys.map((key) => [key, undefined])));

describe("a cauldron", () => {
  it("has its progress, its four Boosts and its Bubbles found", () => {
    const [, quicc] = parse({
      CauldronInfo: cauldrons({
        // The 36th place is no Bubble.
        levels: { 1: { 0: 9, 1: 1, 4: 30, 35: 1 } },
        progress: { 1: 812.5 },
      }),
      CauldUpgLVs: list(32, { 4: 11, 5: 12, 6: 13, 7: 14 }),
      CauldUpgXPs: list(32, { 4: 1.5, 5: 2.5, 6: 3.5, 7: 4.5 }),
    }).cauldrons;
    expect(quicc).toEqual({
      progress: 812.5,
      speed: { level: 11, progress: 1.5 },
      luck: { level: 12, progress: 2.5 },
      cost: { level: 13, progress: 3.5 },
      extra: { level: 14, progress: 4.5 },
      bubblesFound: 3,
      places: 2,
    });
  });

  it("has four places once it is Ivory", () => {
    const places = (ivory: unknown) =>
      parse({ OptLacc: options({ 32: ivory }) }).cauldrons.map(
        (one) => one.places
      );
    expect(places("0100")).toEqual([2, 4, 2, 2]);
    // Never written.
    expect(places(0)).toEqual([2, 2, 2, 2]);
    expect(places("01")).toEqual([null, null, null, null]);
  });

  it("is unknown where the Save lacks it", () => {
    const unknown = { level: null, progress: null };
    expect(
      without("CauldronInfo", "CauldUpgLVs", "CauldUpgXPs").cauldrons[0]
    ).toEqual({
      progress: null,
      speed: unknown,
      luck: unknown,
      cost: unknown,
      extra: unknown,
      bubblesFound: null,
      places: 2,
    });
    expect(without("OptLacc").cauldrons[0]!.places).toBeNull();
  });
});

describe("a liquid", () => {
  const liquidOf = (
    data: Record<string, unknown> = {},
    place = 0
  ): SavedLiquid => {
    const liquid = parse(data).liquids[place]!;
    if (liquid === null || liquid === "locked") {
      throw new Error(`liquid ${place} is ${liquid}`);
    }
    return liquid;
  };
  const gems = (changes: Changes) => JSON.stringify(list(200, changes));

  it("is locked below 0, and unknown where the Save lacks it", () => {
    expect(parse().liquids.slice(1)).toEqual(["locked", "locked", "locked"]);
    expect(without("CauldronInfo").liquids).toEqual([null, null, null, null]);
  });

  it("starts at a cap of 10 and 0.7 an hour at the least", () => {
    const liquid = liquidOf();
    expect(liquid.amount).toBe(5);
    expect(liquid.places).toBe(2);
    expect(liquid.cap.atLeast).toBe(10);
    expect(liquid.rate.atLeast).toBeCloseTo(0.7, 9);
    expect(liquid.cap.missing.toSorted()).toEqual([
      "lab",
      "meals",
      "riftSkill",
      "saltLick",
      "stamps",
    ]);
    expect(liquid.rate.missing.toSorted()).toEqual([
      "lab",
      "saltLick",
      "stamps",
      "vote",
    ]);
  });

  const raisedCap = {
    CauldronInfo: cauldrons({ levels: { 4: { 4: 2 } }, liquids: { 1: 0 } }),
    CauldUpgLVs: list(32, { 18: 20 }),
    CauldronP2W: payToWin({ 1: { 1: 15 } }),
    ArcadeUpg: JSON.stringify(list(80, { 7: 25 })),
  };

  it("adds its Cap level, Vial, Pay 2 Win and the Arcade to the cap", () => {
    const liquid = liquidOf(raisedCap);
    expect(liquid.capLevel).toEqual({ level: 20, progress: 0 });
    // 10 + 20 + 6 + 15 + 5
    expect(liquid.cap.atLeast).toBeCloseTo(56, 9);
    expect(liquidOf(raisedCap, 1).cap.atLeast).toBeCloseTo(15, 9);
  });

  it("holds more in a Bleach and in a Dragonic cauldron", () => {
    const bleach = { GemItemsPurchased: gems({ 106: 1 }) };
    const dragonic = { OptLacc: options({ 123: 1 }) };
    const withBleach = liquidOf({ ...raisedCap, ...bleach });
    expect(withBleach.cap.atLeast).toBeCloseTo(84, 9);
    expect(withBleach.places).toBe(3);
    expect(liquidOf({ ...raisedCap, ...dragonic }).cap.atLeast).toBeCloseTo(
      112,
      9
    );
    const both = { ...raisedCap, ...bleach, ...dragonic };
    expect(liquidOf(both).cap.atLeast).toBeCloseTo(168, 9);
    // One of each is that of the first liquid.
    expect(liquidOf(both, 1).cap.atLeast).toBeCloseTo(15, 9);
    expect(liquidOf(both, 1).places).toBe(2);
    expect(liquidOf(bleach).rate.atLeast).toBeCloseTo(1.05, 9);
    expect(liquidOf({ ...bleach, ...dragonic }).rate.atLeast).toBeCloseTo(
      1.365,
      9
    );
  });

  it("holds more with Da Daily Drip, by all Alchemy levels", () => {
    expect(
      liquidOf({
        CauldronInfo: cauldrons({ levels: { 3: { 7: 100 } } }),
        Lv0_0: skills(20),
        Lv0_1: skills(5),
      }).cap.atLeast
    ).toBeCloseTo(25, 9);
  });

  it("holds five times as much once lab bonus 6 is proved", () => {
    const { cap, rate } = liquidOf({
      Lab: rows(15, 40, { 0: { 0: 753, 1: 113 } }),
      Lv0_0: skills(23, 1000),
      AFKtarget_0: "Laboratory",
    });
    expect(cap.atLeast).toBe(50);
    expect(rate.atLeast).toBeCloseTo(0.7, 9);
    expect([...cap.missing, ...rate.missing]).not.toContain("lab");
  });

  it("runs faster by its levels, who works at it, a Sigil and the vault", () => {
    expect(
      liquidOf({
        CauldUpgLVs: list(32, { 19: 25 }),
        CauldronP2W: payToWin({ 1: { 0: 100 }, 4: { 41: 1 } }),
        CauldronJobs1: [-1, 4],
        UpgVault: list(90, { 38: 2 }),
      }).rate.atLeast
      // Levels: 50% and 200%. The rest: 19.95262%, 25% and 10%.
    ).toBeCloseTo(0.7 * 3.5 * 1.549_526_2, 6);
  });

  it("counts the fourth's Rate level from Alchemy level 120 only", () => {
    const fourth = (level: number) =>
      liquidOf(
        {
          CauldronInfo: cauldrons({ liquids: { 1: 0, 2: 0, 3: 0 } }),
          CauldUpgLVs: list(32, { 31: 25 }),
          Lv0_1: skills(level),
        },
        3
      ).rate.atLeast;
    expect(fourth(119)).toBeCloseTo(0.7, 9);
    expect(fourth(120)).toBeCloseTo(1.05, 9);
  });

  it("names what the Save lacks", () => {
    const { cap, rate, places } = liquidOf({
      GemItemsPurchased: undefined,
      CauldronP2W: undefined,
      CauldronJobs1: undefined,
      UpgVault: undefined,
    });
    expect(places).toBeNull();
    expect(cap.missing).toEqual(expect.arrayContaining(["bleach", "payToWin"]));
    expect(rate.missing).toEqual(
      expect.arrayContaining([
        "bleach",
        "payToWin",
        "workers",
        "sigil",
        "vault",
      ])
    );
  });
});

describe("Pay 2 Win", () => {
  it("has each level and the highest it goes", () => {
    const {
      cauldrons: brews,
      liquids,
      vials,
      player,
    } = parse({
      CauldronP2W: payToWin({
        0: { 3: 21, 4: 22, 5: 23 },
        1: { 0: 31, 1: 32, 2: -1, 3: -1 },
        2: { 0: 4, 1: 5 },
        3: { 0: 6, 1: 7 },
      }),
    }).payToWin;
    expect(brews).toHaveLength(4);
    expect(brews[1]).toEqual({
      speed: { level: 21, highest: 150 },
      newBubble: { level: 22, highest: 125 },
      boostReq: { level: 23, highest: 100 },
    });
    expect(liquids).toHaveLength(4);
    expect(liquids[0]).toEqual({
      regen: { level: 31, highest: 100 },
      capacity: { level: 32, highest: 80 },
    });
    expect(liquids[1]).toEqual({
      regen: { level: "locked", highest: 100 },
      capacity: { level: "locked", highest: 80 },
    });
    expect(vials).toEqual({
      attempts: { level: 4, highest: 15 },
      rng: { level: 5, highest: 45 },
    });
    // The best Alchemy level of the account.
    expect(player).toEqual({
      speed: { level: 6, highest: 48 },
      exp: { level: 7, highest: 48 },
    });
  });

  it("is unknown where the Save lacks it", () => {
    const { vials, player } = parse({
      CauldronP2W: undefined,
      Lv0_0: list(3),
    }).payToWin;
    expect(vials.attempts).toEqual({ level: null, highest: 15 });
    expect(player.speed).toEqual({ level: null, highest: null });
  });
});

describe("the Sigils", () => {
  it("have their charge and tier", () => {
    const { sigils } = parse({
      CauldronP2W: payToWin({ 4: { 0: 77.5, 1: 1, 46: 3 } }),
    });
    expect(sigils).toHaveLength(24);
    expect(sigils[0]).toMatchObject({ charge: 77.5, tier: 1 });
    expect(sigils[23]).toMatchObject({ charge: 3, tier: -1 });
  });

  it("open one after the other", () => {
    const { sigils } = parse({
      CauldronP2W: payToWin({ 4: { 1: 0, 3: -1 } }),
    });
    expect(sigils.slice(0, 3).map(({ opened }) => opened[0])).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("open their higher tiers with the Emporium, Spelunking and Research", () => {
    const ninja = (letters: string) =>
      JSON.stringify(
        list(103).map((_, i) => (i === 102 ? list(10, { 9: letters }) : []))
      );
    const spelunk = rows(53, 50, { 0: { 6: 1 } });
    const research = rows(12, 240, { 0: { 128: 1 } });
    const higher = (data: Record<string, unknown>) =>
      parse(data).sigils[0]!.opened.slice(1);
    expect(higher({})).toEqual([true, false, false, false]);
    expect(higher({ Ninja: ninja("aEc") })).toEqual([true, true, false, false]);
    expect(higher({ Spelunk: spelunk })).toEqual([true, false, true, false]);
    expect(higher({ Research: research })).toEqual([true, false, false, false]);
    expect(higher({ Spelunk: spelunk, Research: research })).toEqual([
      true,
      false,
      true,
      true,
    ]);
    expect(
      higher({ Ninja: undefined, Spelunk: undefined, Research: undefined })
    ).toEqual([true, null, null, null]);
  });

  it("charge by 1 an hour for each character at the least", () => {
    const { atLeast, missing } = parse().sigilRate;
    expect(atLeast).toBe(1);
    expect(missing).toEqual([
      "stamps",
      "summoning",
      "vote",
      "artifact",
      "meritocracy",
    ]);
  });

  it("charge faster by everything that can be read", () => {
    expect(
      parse({
        AchieveReg: JSON.stringify(list(400, { 112: -1 })),
        GemItemsPurchased: JSON.stringify(list(200, { 110: 2 })),
        CauldronP2W: payToWin({ 4: { 25: 2 } }),
        CauldronInfo: cauldrons({ levels: { 4: { 61: 2, 74: 3 } } }),
        Sushi: JSON.stringify([
          [],
          [],
          [],
          [],
          [],
          list(60).map((_, i) => (i < 42 ? 0 : -1)),
        ]),
        ArcadeUpg: JSON.stringify(list(80, { 43: 10 })),
        Spelunk: rows(53, 50, { 9: { 20: 25 }, 18: { 31: 1 } }),
      }).sigilRate.atLeast
      // 20% + 100% + 40% + 8% added up; Sushi, Arcade, Vial, palette, legend.
    ).toBeCloseTo(2.68 * 2 * 1.1 * 1.12 * 2 * 2.5, 6);
  });
});

describe("lab bonus 12, without which no Sigil charges", () => {
  type Person = { x: number; y: number; afk?: string };
  /** Lab level 40 gives a reach of 130. */
  const charges = (...people: Person[]) =>
    parse({
      Lab: rows(15, 40, {
        0: Object.fromEntries(
          people.flatMap(({ x, y }, i) => [
            [2 * i, x],
            [2 * i + 1, y],
          ])
        ),
      }),
      ...Object.fromEntries(
        people.flatMap(({ afk = "Laboratory" }, i) => [
          [`Lv0_${i}`, skills(20, 40)],
          [`AFKtarget_${i}`, afk],
        ])
      ),
    }).sigilsCharge;
  const line: Person[] = [
    { x: 140, y: 290 },
    { x: 240, y: 340 },
    { x: 340, y: 380 },
  ];
  const farOff = { x: 1400, y: 20 };

  it("is proved by a line of characters that gets there", () => {
    expect(charges(...line)).toBe(true);
  });

  it("is unknown, never off, when the least reaches do not get there", () => {
    expect(charges(line[0]!, line[1]!)).toBeNull();
    expect(
      charges(line[0]!, { ...line[1]!, afk: "Somewhere" }, line[2]!)
    ).toBeNull();
    expect(charges(line[0]!, line[1]!, { x: 340, y: 520 })).toBeNull();
    expect(without("Lab").sigilsCharge).toBeNull();
  });

  it("is unknown when a character before the line may be its start", () => {
    expect(charges(farOff, ...line)).toBeNull();
  });
});

describe("who works where", () => {
  it("is one post for each character", () => {
    const jobs = [-1, 2, 5, 112.3, 100.1, 300];
    const { workers } = parse({
      CauldronJobs1: jobs,
      ...Object.fromEntries(jobs.map((_, i) => [`Lv0_${i}`, skills(10 + i)])),
    });
    expect(workers).toEqual([
      { character: 0, level: 10, post: "none" },
      { character: 1, level: 11, post: { at: "cauldron", cauldron: 2 } },
      { character: 2, level: 12, post: { at: "liquid", liquid: 1 } },
      { character: 3, level: 13, post: { at: "sigil", sigil: 12 } },
      { character: 4, level: 14, post: { at: "sigil", sigil: 0 } },
      { character: 5, level: 15, post: null },
    ]);
  });

  it("is unknown, not nowhere, where the Save lacks it", () => {
    expect(without("CauldronJobs1").workers.map(({ post }) => post)).toEqual([
      null,
      null,
    ]);
  });
});

describe("the rest", () => {
  it("is read from its places", () => {
    expect(
      parse({
        CauldronP2W: payToWin({ 5: { 0: 3 } }),
        OptLacc: options({ 409: 8 }),
        Dream: list(20, { 5: 6 }),
      })
    ).toMatchObject({
      vialAttemptsLeft: 3,
      sigilSkips: 8,
      overflowLevel: 6,
      // Of the character played last.
      coins: 9000,
    });
  });

  it("is unknown where the Save lacks it", () => {
    expect(without("CauldronP2W", "OptLacc", "Dream", "Money_1")).toMatchObject(
      {
        vialAttemptsLeft: null,
        sigilSkips: null,
        overflowLevel: null,
        coins: null,
      }
    );
  });
});
