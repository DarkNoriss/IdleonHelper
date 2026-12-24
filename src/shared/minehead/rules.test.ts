import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseMinehead } from "@/parsers/minehead";
import type { DepthChargeCuts } from "@/types/minehead";
import {
  baseDamageWith,
  blocks,
  dailyTries,
  depthCharges,
  goldenTiles,
  gridSize,
  isMaxed,
  lives,
  type MineheadAccount,
  type MineheadUpgrades,
  mineCurrencyPerHourWith,
  nextOpponent,
  opponentHp,
  serverCostValue,
  serverHpValue,
  fittingServerCost,
  sushiDiscount,
  upgradeCost,
  upgradeQuantity,
  upgradeResearchLevel,
  withLevels,
} from "./rules";
import { OPPONENTS, UPGRADES } from "./tables";

const NO_CUTS: DepthChargeCuts = {
  superBit66: false,
  cloud41: false,
  emporium45: false,
  legendTalent40: 0,
};
const THREE_CUTS = {
  ...NO_CUTS,
  superBit66: true,
  cloud41: true,
  emporium45: true,
};
const ALL_CUTS = { ...THREE_CUTS, legendTalent40: 6 };

const threeDigits = (value: number | null) => Number(value?.toPrecision(3));

/** From the research on the game's code (#538): HP with the server value
 *  1.01, Depth Charges with 0, 3 and 6 cut. */
const RESEARCHED: [string, number, number, number, number][] = [
  ["Bronzehead", 5, 1, 1, 1],
  ["Gemhead", 14.4, 1, 1, 1],
  ["Yarnhead", 42.1, 1, 1, 1],
  ["Sashimihead", 117, 2, 1, 1],
  ["Bleckhead", 304, 2, 1, 1],
  ["Saturnhead", 756, 2, 1, 1],
  ["Basshead", 1.8e3, 3, 1, 1],
  ["Kelphead", 7.7e3, 4, 1, 1],
  ["Snouthead", 1.73e4, 4, 1, 1],
  ["Threadhead", 3.82e4, 5, 2, 1],
  ["Clownhead", 1.54e5, 5, 2, 1],
  ["Goldhead", 3.32e5, 5, 2, 1],
  ["Maizehead", 2.82e6, 6, 3, 1],
  ["Ironhead", 1.1e7, 7, 4, 1],
  ["Purrhead", 2.28e7, 8, 5, 2],
  ["Screamhead", 4.72e7, 10, 7, 4],
  ["Ballhead", 1.79e8, 10, 7, 4],
  ["Grosshead", 3.64e8, 11, 8, 5],
  ["Blindhead", 7.36e8, 12, 9, 6],
  ["Detahead", 1.1e10, 12, 9, 6],
  ["Brainhead", 2.19e10, 12, 9, 6],
  // 43,749,947,805: the research rounded it twice, to 4.38e10
  ["Raspberryhead", 4.37e10, 14, 11, 8],
  ["Leopahead", 1.61e11, 14, 11, 8],
  ["Baldhead", 3.18e11, 14, 11, 8],
  ["Royalhead", 6.27e11, 15, 12, 9],
  ["Stouthead", 2.28e12, 15, 12, 9],
  ["Chillhead", 1.79e13, 16, 13, 10],
  ["Summerhead", 3.49e13, 17, 14, 11],
  ["Tentahead", 1.26e14, 18, 15, 12],
  ["Humungohead", 2.45e14, 18, 15, 12],
  ["Mr. Minehead", 4.75e14, 19, 16, 13],
  ["Boghead", 1.7e15, 19, 16, 13],
];

describe("the Opponents", () => {
  it("have the HP and Depth Charges of the game's code", () => {
    expect(
      OPPONENTS.map(({ name }, i) => [
        name,
        threeDigits(opponentHp(i)),
        depthCharges(i, NO_CUTS),
        depthCharges(i, THREE_CUTS),
        depthCharges(i, ALL_CUTS),
      ])
    ).toEqual(RESEARCHED);
  });

  it("have the HP and Depth Charges seen live for the 13th and 14th", () => {
    expect(Math.abs(opponentHp(12) - 2_822_824)).toBeLessThanOrEqual(1);
    expect(Math.abs(opponentHp(13) - 10_975_725)).toBeLessThanOrEqual(1);
    expect(depthCharges(12, THREE_CUTS)).toBe(3);
    expect(depthCharges(13, THREE_CUTS)).toBe(4);
  });

  it("stay at the last one, however many were beaten", () => {
    expect(nextOpponent(12)).toBe(12);
    expect(nextOpponent(31)).toBe(31);
    expect(nextOpponent(40)).toBe(31);
  });
});

describe("the cuts of Depth Charges", () => {
  it("count Legend talent 40 once for every 2 levels, at most 3", () => {
    const at = (legendTalent40: number) =>
      depthCharges(30, { ...NO_CUTS, legendTalent40 });
    expect([0, 1, 2, 3, 4, 5, 6, 9].map(at)).toEqual([
      19, 18, 18, 17, 17, 16, 16, 16,
    ]);
  });

  it("leave the Depth Charges unknown when any of them is unknown", () => {
    for (const cut of Object.keys(ALL_CUTS)) {
      expect(depthCharges(12, { ...ALL_CUTS, [cut]: null })).toBeNull();
    }
  });
});

describe("the server value of the HP", () => {
  it("comes out of an HP on the screen", () => {
    expect(serverHpValue(12, 2_822_824)).toBeCloseTo(1.01, 6);
    expect(serverHpValue(13, 10_975_725)).toBeCloseTo(1.01, 6);
  });

  it("changes the HP from the 11th Opponent on", () => {
    expect(opponentHp(9, 1.2)).toBe(opponentHp(9, 1));
    expect(opponentHp(10, 1.2) / opponentHp(10, 1)).toBeCloseTo(1.2, 12);
  });

  it("is unknown from an Opponent it does not touch or an HP not read", () => {
    expect(serverHpValue(9, opponentHp(9))).toBeNull();
    expect(serverHpValue(12, 0)).toBeNull();
    expect(serverHpValue(12, Number.NaN)).toBeNull();
  });

  it("is never below 1, as in the game", () => {
    expect(serverHpValue(12, 1000)).toBe(1);
  });
});

/** An account's levels by upgrade; the ones not named are 0. */
const upgrades = (
  levels: Record<number, number | null>,
  doubledUpgrades: number[] | null = []
): MineheadUpgrades => ({
  upgradeLevels: UPGRADES.map((_, i) =>
    levels[i] === undefined ? 0 : levels[i]
  ),
  doubledUpgrades,
});

const NONE = upgrades({});

/** The levels of the account before the 99 levels bought live (#539). */
const BEFORE = upgrades({
  0: 96,
  1: 6,
  2: 5,
  3: 56,
  4: 66,
  5: 75,
  6: 2,
  7: 51,
  8: 2,
  9: 13,
  10: 1,
  11: 5,
});
/** What was bought: upgrade, levels, Mine Currency. */
const BOUGHT: [number, number, number][] = [
  [0, 6, 182e3],
  [2, 2, 706e3],
  [3, 16, 628e3],
  [4, 23, 1.06e6],
  [7, 26, 1.13e6],
  [8, 2, 107e3],
  [9, 13, 1.26e6],
  [11, 4, 84e3],
  [12, 1, 11e3],
  [13, 3, 106e3],
  [14, 1, 87e3],
  [16, 1, 704e3],
  [1, 1, 140e3],
];
const AFTER = BOUGHT.reduce(
  (account, [upgrade, levels]) => withLevels(account, upgrade, levels),
  BEFORE
);
/** Its Sushi bonuses. */
const DISCOUNT = 50;

/** From the research (#538): Research level, cost at level 0 with the server
 *  value 1.31 and no discount. */
const RESEARCHED_UPGRADES: [string, number, number][] = [
  ["Base Damage I", 1, 5],
  ["Numbas", 4, 6],
  ["Grid Expansion", 7, 7],
  ["Bettah Numbahs", 11, 9],
  ["Mega Damage I", 14, 11.5],
  ["Miney Farmey I", 17, 28.3],
  ["Extra Lives", 21, 68.3],
  ["Base Damage II", 24, 161],
  ["Golden Tiles", 27, 372],
  ["Big Hit Combos", 31, 850],
  ["Boom Blocker", 34, 2.51e3],
  ["Final Round Fury", 38, 7.34e3],
  ["Multiplier Madness", 42, 2.13e4],
  ["Moar Moar Multi's", 45, 6.12e4],
  ["Triple Crown Hunter", 48, 1.75e5],
  ["Crown Craze", 52, 4.97e5],
  ["Legal Cheating Button", 55, 1.41e6],
  ["Awesome Additives", 58, 3.96e6],
  ["Always Adding", 62, 1.11e7],
  ["Clutch Overtime Block", 65, 3.11e7],
  ["Classic Flags", 68, 8.67e7],
  ["Mega Damage II", 72, 2.41e8],
  ["Miney Farmey II", 76, 6.68e8],
  ["Jackpot Time", 79, 1.85e9],
  ["Record Breaking Jackpots", 83, 5.09e9],
  ["Base Damage III", 86, 1.4e10],
  ["El' Cheapo Upgrado", 89, 3.85e10],
  ["Mega Damage III", 93, 1.06e11],
  ["Miney Damagey Synergy", 96, 2.9e11],
];

/** Read off the Upgrades tab before the 99 levels (#539), from upgrade 0 on. */
const SHOWN_COSTS = [
  23.6e3, 140e3, 83.1e3, 11.3e3, 10.2e3, 18.1e3, 2.14e6, 10.4e3, 12e3, 12.9e3,
  1.26e12, 13.7e3, 10.7e3, 30.6e3, 87.5e3, 249e3, 704e3, 1.99e6, 5.57e6, 15.6e6,
  43.4e6,
];

const off = (value: number | null, seen: number) =>
  Math.abs((value ?? Number.NaN) / seen - 1);

describe("the Minehead upgrades", () => {
  it("have the Research levels and costs of the game's code", () => {
    expect(
      UPGRADES.map(({ name }, i) => [
        name,
        upgradeResearchLevel(i),
        threeDigits(upgradeCost(i, NONE, 0)),
      ])
    ).toEqual(RESEARCHED_UPGRADES);
  });

  it("cost what the screen showed", () => {
    for (const [i, shown] of SHOWN_COSTS.entries()) {
      expect(off(upgradeCost(i, BEFORE, DISCOUNT), shown)).toBeLessThan(0.01);
    }
  });

  it("cost what the 99 levels bought live took, within the rounding", () => {
    expect(BOUGHT.reduce((sum, [, levels]) => sum + levels, 0)).toBe(99);
    for (const [upgrade, levels, paid] of BOUGHT) {
      let sum = 0;
      for (let bought = 0; bought < levels; bought += 1) {
        sum += upgradeCost(
          upgrade,
          withLevels(BEFORE, upgrade, bought),
          DISCOUNT
        )!;
      }
      expect(off(sum, paid)).toBeLessThan(0.035);
    }
  });

  it("cost less with El' Cheapo Upgrado, twice as much so when doubled", () => {
    const at = (account: MineheadUpgrades) => upgradeCost(0, account, 0);
    expect(at(upgrades({ 26: 25 }))).toBeCloseTo(4, 12);
    expect(at(upgrades({ 26: 50 }, [26]))).toBeCloseTo(2.5, 12);
  });

  it("cost a tenth at least, whatever the discount", () => {
    expect(upgradeCost(0, NONE, 95)).toBeCloseTo(0.5, 12);
  });

  it("have no cost while something it depends on is unknown", () => {
    expect(upgradeCost(0, upgrades({ 0: null }), 0)).toBeNull();
    expect(upgradeCost(0, upgrades({ 26: null }), 0)).toBeNull();
    expect(upgradeCost(0, upgrades({ 26: 1 }, null), 0)).toBeNull();
    expect(upgradeCost(0, NONE, null)).toBeNull();
    expect(upgradeCost(0, upgrades({}, null), 0)).toBe(5);
  });

  it("are full at their cap, and never without one", () => {
    expect(isMaxed(10, upgrades({ 10: 1 }))).toBe(false);
    expect(isMaxed(10, upgrades({ 10: 2 }))).toBe(true);
    expect(isMaxed(0, upgrades({ 0: 5000 }))).toBe(false);
    expect(isMaxed(10, upgrades({ 10: null }))).toBeNull();
  });

  it("count twice when doubled", () => {
    expect(upgradeQuantity(3, upgrades({ 3: 7 }))).toBe(70);
    expect(upgradeQuantity(3, upgrades({ 3: 7 }, [3]))).toBe(140);
    expect(upgradeQuantity(3, upgrades({ 3: 7 }, [4]))).toBe(70);
  });

  it("are unknown while the level, or whether it is doubled, is unknown", () => {
    expect(upgradeQuantity(3, upgrades({ 3: null }))).toBeNull();
    expect(upgradeQuantity(3, upgrades({ 3: 7 }, null))).toBeNull();
  });

  it("are known without the Doublers where these cannot matter", () => {
    // At level 0, and on an upgrade that takes no Minehead Doubler.
    expect(upgradeQuantity(3, upgrades({}, null))).toBe(0);
    expect(upgradeQuantity(6, upgrades({ 6: 2 }, null))).toBe(2);
  });
});

describe("the discount of the Sushi Station", () => {
  it("takes the higher of its two bonuses, by the kinds of Sushi found", () => {
    expect([0, 1, 2, 16, 17, 60].map(sushiDiscount)).toEqual([
      0, 0, 30, 30, 50, 50,
    ]);
    expect(sushiDiscount(null)).toBeNull();
  });
});

/** With what else the measured numbers need: a Coral bonus of 50. */
const account = (
  levels: MineheadUpgrades,
  rest: Partial<MineheadAccount> = {}
): MineheadAccount => ({
  ...levels,
  jellyBosses: 0,
  summereadingLevel: 210,
  bestHit: null,
  ...rest,
});

describe("the server value of the costs", () => {
  it("comes out of a cost on the screen", () => {
    expect(serverCostValue(18, 5.57e6, BEFORE, DISCOUNT)).toBeCloseTo(1.31, 2);
    expect(serverCostValue(20, 43.4e6, BEFORE, DISCOUNT)).toBeCloseTo(1.31, 2);
  });

  it("changes the costs from upgrade 10 on", () => {
    expect(upgradeCost(9, NONE, 0, 2)).toBe(upgradeCost(9, NONE, 0, 1));
    expect(
      upgradeCost(10, NONE, 0, 2)! / upgradeCost(10, NONE, 0, 1)!
    ).toBeCloseTo(2, 12);
  });

  it("is unknown when the cost cannot tell it", () => {
    expect(serverCostValue(9, 12.9e3, BEFORE, DISCOUNT)).toBeNull();
    expect(serverCostValue(18, 0, BEFORE, DISCOUNT)).toBeNull();
    expect(serverCostValue(18, 5.57e6, BEFORE, null)).toBeNull();
    expect(serverCostValue(18, 5.57e6, upgrades({ 18: null }), 50)).toBeNull();
  });
});

describe("what a Minehead game starts with", () => {
  it("has the grid of its level", () => {
    const at = (level: number | null) => gridSize(upgrades({ 2: level }));
    expect(at(0)).toEqual({ columns: 3, rows: 3 });
    expect(gridSize(BEFORE)).toEqual({ columns: 5, rows: 4 });
    expect(gridSize(AFTER)).toEqual({ columns: 7, rows: 4 });
    expect(at(16)).toEqual({ columns: 12, rows: 6 });
    expect(at(null)).toBeNull();
  });

  it("has 3 lives and those bought", () => {
    expect(lives(NONE)).toBe(3);
    expect(lives(BEFORE)).toBe(5);
    expect(lives(upgrades({ 6: null }))).toBeNull();
  });

  it("has the Blocks bought", () => {
    expect(blocks(BEFORE)).toBe(1);
    expect(blocks(upgrades({ 10: 2 }, [10]))).toBe(4);
    expect(blocks(upgrades({ 10: 2 }, null))).toBeNull();
  });

  it("has the Golden Tiles bought and one from the 46th Jelly boss", () => {
    expect(goldenTiles(account(AFTER, { jellyBosses: 45 }))).toBe(4);
    expect(goldenTiles(account(AFTER, { jellyBosses: 46 }))).toBe(5);
    expect(
      goldenTiles(account(upgrades({ 8: 4 }, [8]), { jellyBosses: 0 }))
    ).toBe(8);
    expect(goldenTiles(account(AFTER, { jellyBosses: null }))).toBeNull();
    expect(
      goldenTiles(account(upgrades({ 8: null }), { jellyBosses: 0 }))
    ).toBeNull();
  });
});

describe("daily tries", () => {
  it("are 3 and one for each level of square 147", () => {
    expect(dailyTries(0)).toBe(3);
    expect(dailyTries(2)).toBe(5);
    expect(dailyTries(null)).toBeNull();
  });
});

describe("a measured base damage with other levels", () => {
  it("went from 5,870 to 9,522 with the levels bought live", () => {
    expect(
      off(baseDamageWith(5870, account(BEFORE), account(AFTER)), 9522)
    ).toBeLessThan(0.5 / 5870 + 0.5 / 9522);
  });

  it("grows by the next level's share of its own part", () => {
    // 1 + 9 + Coral 50 = 60 flat, 100% + 5%.
    const next = (upgrade: number, now = account(upgrades({ 0: 9, 4: 1 }))) =>
      baseDamageWith(1000, now, withLevels(now, upgrade, 1));
    expect(next(0)).toBeCloseTo((1000 * 61) / 60, 9);
    expect(next(7)).toBeCloseTo((1000 * 63) / 60, 9);
    expect(next(25)).toBeCloseTo((1000 * 72) / 60, 9);
    expect(next(4)).toBeCloseTo((1000 * 110) / 105, 9);
    expect(next(21)).toBeCloseTo((1000 * 125) / 105, 9);
    expect(next(27)).toBeCloseTo((1000 * 155) / 105, 9);
    expect(next(9)).toBe(1000);
    // A doubled Base Damage I: 1 + 18 + 50 = 69, and 2 more a level.
    expect(next(0, account(upgrades({ 0: 9 }, [0])))).toBeCloseTo(
      (1000 * 71) / 69,
      9
    );
  });

  it("has no Coral bonus up to level 200 of the Summereading Shrine", () => {
    const next = (summereadingLevel: number) => {
      const now = account(upgrades({ 0: 9 }), { summereadingLevel });
      return baseDamageWith(1000, now, withLevels(now, 0, 1));
    };
    expect(next(100)).toBeCloseTo(1100, 9);
    expect(next(200)).toBeCloseTo(1100, 9);
    expect(next(201)).toBeCloseTo((1000 * 16) / 15, 9);
  });

  it("needs the shrine only for the upgrades its bonus is added to", () => {
    const now = account(BEFORE, { summereadingLevel: null });
    const next = (upgrade: number) =>
      baseDamageWith(5870, now, withLevels(now, upgrade, 1));
    expect(next(0)).toBeNull();
    expect(next(4)).toBeCloseTo((5870 * 435) / 430, 9);
    expect(next(9)).toBe(5870);
  });

  it("is unknown when a level or the Doublers are unknown", () => {
    const next = (now: MineheadAccount) =>
      baseDamageWith(5870, now, withLevels(now, 0, 1));
    expect(next(account(upgrades({ 0: null })))).toBeNull();
    expect(next(account(upgrades({ 0: 9 }, null)))).toBeNull();
  });
});

describe("a measured Mine Currency per hour with other levels", () => {
  const next = (upgrade: number, rest: Partial<MineheadAccount> = {}) => {
    const now = account(BEFORE, rest);
    return mineCurrencyPerHourWith(11_541, now, withLevels(now, upgrade, 1));
  };

  it("grows by the next level's share", () => {
    // 100% + 75 x 10% + Coral 50% = 900%.
    expect(next(5)).toBeCloseTo((11_541 * 910) / 900, 9);
    expect(next(22)).toBeCloseTo((11_541 * 915) / 900, 9);
    // 2% for each power of 10 of the best Hit.
    expect(next(28, { bestHit: 100_000 })).toBeCloseTo((11_541 * 910) / 900, 9);
    expect(next(0)).toBe(11_541);
  });

  it("is unknown when what it needs is unknown", () => {
    expect(next(28)).toBeNull();
    expect(next(5, { summereadingLevel: null })).toBeNull();
  });

  it("counts no best Hit below 1 against the player", () => {
    expect(next(28, { bestHit: 0 })).toBe(11_541);
  });
});

describe("Minehead as the parser gives it", () => {
  it("goes into the rules as it is", () => {
    const sample = parseMinehead(
      JSON.parse(
        readFileSync(
          path.resolve(
            import.meta.dir,
            "../../../docs/game-data/sample-save.json"
          ),
          "utf8"
        )
      )
    )!;
    expect(gridSize(sample)).toEqual({ columns: 5, rows: 4 });
    expect(goldenTiles(sample)).toBe(2);
    expect(off(upgradeCost(0, sample, DISCOUNT), 23.6e3)).toBeLessThan(0.01);
    expect(baseDamageWith(5870, sample, withLevels(sample, 0, 1))).toBeCloseTo(
      (5870 * 301) / 300,
      9
    );
    expect(depthCharges(12, sample.depthChargeCuts)).toBeNull();
  });
});

describe("the cost server value a shown cost fits", () => {
  const account = { upgradeLevels: UPGRADES.map(() => 0), doubledUpgrades: [] };
  const fits = (upgrade: number, value: number, held: number | null = null) => {
    const cost = upgradeCost(upgrade, account, 50, value)!;
    return fittingServerCost(
      upgrade,
      { cost, off: cost / 1000 },
      account,
      50,
      held
    );
  };

  it("the held one while it fits, else the one with two decimals", () => {
    expect(fits(13, 1.31)).toBe(1.31);
    expect(fits(13, 1.35, 1.35)).toBe(1.35);
    expect(fits(20, 1.35, 1.34)).toBe(1.35);
  });

  it("none for an early upgrade, or where none fits", () => {
    expect(fits(9, 1.31)).toBeNull();
    expect(fits(28, 1.3149)).toBeNull();
  });
});
