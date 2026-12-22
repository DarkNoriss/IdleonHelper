import { describe, expect, it } from "bun:test";
import { doublerCounts } from "@/shared/sushi/doublers";
import sampleSave from "../../docs/game-data/sample-save.json";
import { parseSushiStation } from "./sushi-station";
import {
  computeCurrencyMulti,
  dailyPlateExp,
  type ExternalSources,
  fuelCapacity,
  fuelGenPerHr,
  KNOWLEDGE_CAT_VALUE,
  knowledgeBonusTotals,
  knowledgeExpPerCreation,
  knowledgeXpReq,
  pendingKnowledgeLevels,
  TIER_TO_KNOWLEDGE_CAT,
  upgCost,
  upgradeQTY,
} from "./sushi-station-formulas";

const sampleSushi = () => JSON.parse(sampleSave.data.Sushi) as number[][];

/** Sushi data with every array empty but the ones given. */
const station = (parts: Partial<Record<number, number[]>>): number[][] =>
  Array.from({ length: 8 }, (_, i) => parts[i] ?? []);

describe("Knowledge constants (Research[33..35])", () => {
  it("lists a category for Tiers 1-59, the last five Tiers 55-59 included", () => {
    expect(TIER_TO_KNOWLEDGE_CAT).toHaveLength(59);
    expect(TIER_TO_KNOWLEDGE_CAT.slice(54)).toEqual([3, 5, 8, 7, 5]);
    expect(KNOWLEDGE_CAT_VALUE).toEqual([
      20, 2, 0.1, 10, 3, 0.05, 1, 2, 0.2, 0.2, 100,
    ]);
  });

  it("sums Tiers 60-64 into the bucks category (0), as the game's MaxTier 63 loop does", () => {
    const levels = Array.from({ length: 64 }, () => 0);
    levels[59] = 2; // Tier 60, discovered: 20 * 2 * 1 * (1 + 59/30)
    const discovery = Array.from({ length: 64 }, () => 0);
    const totals = knowledgeBonusTotals(station({ 5: discovery, 7: levels }));
    expect(totals[0]).toBeCloseTo(40 * (1 + 59 / 30), 9);
  });
});

describe("knowledgeXpReq", () => {
  it("is (3 + L + L^1.5) * 1.5^max(0, L - 2)", () => {
    expect(knowledgeXpReq(0)).toBe(3);
    expect(knowledgeXpReq(2)).toBeCloseTo(5 + 2 ** 1.5, 9);
    // The #245 write-up: Lv 5 needs 65, Lv 9 needs 666.
    expect(Math.round(knowledgeXpReq(5))).toBe(65);
    expect(Math.round(knowledgeXpReq(9))).toBe(666);
  });
});

describe("pendingKnowledgeLevels", () => {
  it("counts the levels banked EXP pays for, each level's cost taken from the EXP", () => {
    // Lv 0 costs 3, Lv 1 costs 5, Lv 2 costs 7.83.
    expect(pendingKnowledgeLevels(2.9, 0)).toBe(0);
    expect(pendingKnowledgeLevels(3, 0)).toBe(1);
    expect(pendingKnowledgeLevels(8, 0)).toBe(2);
    expect(pendingKnowledgeLevels(15.9, 0)).toBe(3);
  });

  it("finds none on the Sample Save, whose BONUS tab was open", () => {
    const sushi = sampleSushi();
    for (let t = 0; t < 64; t++) {
      expect(pendingKnowledgeLevels(sushi[6]![t]!, sushi[7]![t]!)).toBe(0);
    }
  });
});

/** Upgrade levels by id, 0 for the rest. */
const upgrades = (levels: Record<number, number>): number[] =>
  Array.from({ length: 50 }, (_, id) => levels[id] ?? 0);

describe("knowledgeExpPerCreation", () => {
  const noKnowledge = Array.from({ length: 11 }, () => 0);

  it("is nothing before Seared Knowledge", () => {
    expect(
      knowledgeExpPerCreation(upgrades({ 37: 10 }), [], noKnowledge, false, 1)
    ).toBe(0);
  });

  it("is 1 EXP with Seared Knowledge alone, x2 in a Lithium column at base Fire effects", () => {
    const owned = upgrades({ 13: 1 });
    expect(knowledgeExpPerCreation(owned, [], noKnowledge, false, 1)).toBe(1);
    expect(knowledgeExpPerCreation(owned, [], noKnowledge, true, 1)).toBe(2);
  });

  it("multiplies 2nd Degree (1 + Q/10), 3rd Degree (1 + Q/100), Lithium (1 + Fire effect base) and Knowledge EXP (1 + K1/100)", () => {
    const owned = upgrades({ 13: 1, 37: 20, 38: 50 });
    const knowledge = [...noKnowledge];
    knowledge[1] = 100;
    // 3 * 1.5 * 2.5 * 2
    expect(
      knowledgeExpPerCreation(owned, [], knowledge, true, 1.5)
    ).toBeCloseTo(22.5, 9);
    expect(
      knowledgeExpPerCreation(owned, [], knowledge, false, 1.5)
    ).toBeCloseTo(9, 9);
  });
});

describe("dailyPlateExp", () => {
  const upgrades = Array.from({ length: 50 }, () => 0);
  const noKnowledge = Array.from({ length: 11 }, () => 0);

  it("gives a Milktoast Plate's own Tier 1 EXP a day and a Cold Plate's lower Tiers 0.2 each, at base effects", () => {
    // Position 0: Tier 4 (0-based 3) on Cold; position 1: Tier 3 on Milktoast.
    const tiers = [3, 2, -1];
    const plates = [2, 3, 0];
    const fires = Array.from({ length: 15 }, () => 1);
    const exp = dailyPlateExp(
      station({ 0: tiers, 1: plates, 3: fires }),
      upgrades,
      [],
      noKnowledge,
      1
    );
    expect(exp).toHaveLength(64);
    expect(exp.slice(0, 4)).toEqual([0.2, 0.2, 1.2, 0]);
    expect(exp.slice(4).every((e) => e === 0)).toBe(true);
  });

  it("doubles a Plate's EXP in a Lithium column and needs no Seared Knowledge", () => {
    const fires = Array.from({ length: 15 }, () => 1);
    fires[0] = 3;
    const exp = dailyPlateExp(
      station({ 0: [4], 1: [3], 3: fires }),
      upgrades,
      [],
      noKnowledge,
      1
    );
    expect(exp[4]).toBe(2);
  });
});

describe("Doublers (Spelunk[52])", () => {
  const noKnowledge = Array.from({ length: 11 }, () => 0);
  const noSources: ExternalSources = {
    hasBundleV: false,
    atom14: 0,
    sailing39: 0,
    arcade67: 0,
    gridBonus189: 0,
    mineheadBonus11: 0,
    gamingSuperBit67: 0,
    buttonBonus2: 0,
    eventShopBonus45: 0,
  };

  it("doubles a listed id's quantity at every level, and no other's", () => {
    const levels = upgrades({ 8: 4, 30: 7 });
    expect(upgradeQTY(30, levels, [])).toBe(14);
    expect(upgradeQTY(30, levels, [30])).toBe(28);
    expect(upgradeQTY(8, levels, [30])).toBe(60);
  });

  it("doubles a listed id that takes no Doubler too: the game looks in the list only", () => {
    expect(upgradeQTY(6, upgrades({ 6: 20 }), [6])).toBe(40);
  });

  it("adds nothing at level 0", () => {
    expect(upgradeQTY(30, upgrades({}), [30])).toBe(0);
  });

  it("bucks: Customer Surcharge I counts twice in its sum", () => {
    // Q30 = 2 * 25 = 50 %, Q31 = 3 * 10 = 30 %.
    const levels = upgrades({ 30: 25, 31: 10 });
    const multi = (doubled: number[]) =>
      computeCurrencyMulti(
        levels,
        doubled,
        station({}),
        0,
        noKnowledge,
        noSources
      );
    expect(multi([])).toBeCloseTo(1.8, 12);
    expect(multi([30])).toBeCloseTo(2.3, 12);
  });

  it("fuel generation: Fastburn Fuel II's +Q% doubles, its x(1 + L/100) does not", () => {
    // Q9 = 100 * 10 = 1000 %: 50 * 11 * 1.1, doubled 50 * 21 * 1.1.
    const gen = (doubled: number[]) =>
      fuelGenPerHr(
        upgrades({ 9: 10 }),
        doubled,
        station({}),
        noKnowledge,
        0,
        false
      );
    expect(gen([])).toBeCloseTo(605, 9);
    expect(gen([9])).toBeCloseTo(1155, 9);
  });

  it("fuel cap: Fuel Capacity II's +Q% doubles, its x(1 + L/100) does not", () => {
    // Q2 = 200 * 10 = 2000 %: 200 * 21 * 1.1, doubled 200 * 41 * 1.1.
    const cap = (doubled: number[]) =>
      fuelCapacity(upgrades({ 2: 10 }), doubled, noKnowledge, false);
    expect(cap([])).toBeCloseTo(4620, 9);
    expect(cap([2])).toBeCloseTo(9020, 9);
  });

  it("cost: Wholesale Pricing divides by 1 + 2Q/100, and a Doubler leaves its row's own cost", () => {
    // Shop position 0 (Hourly Wage Meter, id 41) costs 5 at level 0.
    const levels = upgrades({ 36: 50 });
    const cost = (doubled: number[]) =>
      upgCost(0, levels, doubled, noKnowledge, 0);
    expect(cost([])).toBeCloseTo(5 / 1.5, 9);
    expect(cost([36])).toBeCloseTo(2.5, 9);
    expect(cost([41])).toBe(cost([]));
  });

  it("Knowledge EXP: 2nd Degree Searing on a Creation, 3rd Degree Searing on a Creation and a Plate", () => {
    const owned = upgrades({ 13: 1, 37: 20, 38: 50 });
    const creation = (doubled: number[]) =>
      knowledgeExpPerCreation(owned, doubled, noKnowledge, false, 1);
    // (1 + Q37/10) * (1 + Q38/100)
    expect(creation([])).toBeCloseTo(4.5, 9);
    expect(creation([37])).toBeCloseTo(7.5, 9);
    expect(creation([38])).toBeCloseTo(6, 9);
    const plate = dailyPlateExp(
      station({ 0: [4], 1: [3], 3: Array.from({ length: 15 }, () => 1) }),
      owned,
      [38],
      noKnowledge,
      1
    );
    expect(plate[4]).toBeCloseTo(2, 9);
  });
});

describe("the Doublers a Save holds", () => {
  /** The Sample Save with `Spelunk` replaced; the key removed when undefined. */
  const doubledIn = (spelunk: unknown) => {
    const { Spelunk: _, ...data } = sampleSave.data;
    return parseSushiStation({
      ...sampleSave,
      data: spelunk === undefined ? data : { ...data, Spelunk: spelunk },
    })!.doubledUpgrades;
  };
  const withList = (list: unknown): string => {
    const spelunk = JSON.parse(sampleSave.data.Spelunk) as unknown[];
    spelunk[52] = list;
    return JSON.stringify(spelunk);
  };

  it("are the ids of Spelunk[52], none on the Sample Save", () => {
    expect(parseSushiStation(sampleSave)!.doubledUpgrades).toEqual([]);
    expect(doubledIn(withList([33, 22]))).toEqual([33, 22]);
  });

  it("are none when the key is missing or malformed", () => {
    expect(doubledIn(undefined)).toEqual([]);
    expect(doubledIn("")).toEqual([]);
    expect(doubledIn("[[1,")).toEqual([]);
    expect(doubledIn("{}")).toEqual([]);
    expect(doubledIn("[]")).toEqual([]);
    expect(doubledIn(withList(null))).toEqual([]);
    expect(doubledIn(withList(33))).toEqual([]);
  });

  it("leaves out an entry that is no id: a null is not id 0", () => {
    expect(
      doubledIn(withList([null, "", " ", true, [], -1, 2.5, "33", 22]))
    ).toEqual([33, 22]);
  });
});

describe("the Doublers a Save owns (#383)", () => {
  type Edit = {
    menagerie?: unknown;
    bundles?: unknown;
    companions?: unknown;
    tokens?: unknown;
    placed?: number[];
  };
  /** The Sample Save, which owns none, with some of the sources filled. */
  const station = (edit: Edit) => {
    const spelunk = JSON.parse(sampleSave.data.Spelunk) as unknown[];
    spelunk[52] = edit.placed ?? [];
    const opt = Array.from({ length: 607 }, () => 0 as unknown);
    opt[606] = edit.tokens ?? 0;
    return parseSushiStation({
      ...sampleSave,
      data: {
        ...sampleSave.data,
        Spelunk: JSON.stringify(spelunk),
        OptLacc: opt,
        BundlesReceived: edit.bundles ?? {},
        ...("menagerie" in edit ? { Menagerie: edit.menagerie } : {}),
      },
      companion: { l: edit.companions ?? [] },
    })!;
  };
  const boost = (level: unknown) => {
    const row: unknown[] = [];
    row[10] = level;
    return JSON.stringify([[], [], [], row]);
  };

  it("are none on the Sample Save", () => {
    expect(doublerCounts(parseSushiStation(sampleSave)!)).toEqual({
      owned: 0,
      placed: 0,
      available: 0,
    });
  });

  it("one a level of the Menagerie boost", () => {
    expect(station({ menagerie: boost(2) }).doublersOwned).toBe(2);
  });

  it("three with bundle ban_l", () => {
    expect(station({ bundles: { ban_l: 1 } }).doublersOwned).toBe(3);
    expect(station({ bundles: '{"ban_l":1}' }).doublersOwned).toBe(3);
    expect(station({ bundles: { ban_l: 0, bon_v: 1 } }).doublersOwned).toBe(0);
  });

  it("one with companion 149, two at companion level 2", () => {
    expect(station({ companions: ["149,0,0,387,0"] }).doublersOwned).toBe(1);
    expect(station({ companions: ["149,0,0,387,1"] }).doublersOwned).toBe(2);
    expect(station({ companions: ["14,0,0,149,1"] }).doublersOwned).toBe(0);
  });

  it("one when only a pet bonus token turns companion 149 on", () => {
    expect(station({ tokens: "27,149" }).doublersOwned).toBe(1);
    expect(station({ tokens: 149 }).doublersOwned).toBe(1);
    expect(station({ tokens: "1490,14" }).doublersOwned).toBe(0);
    // Owned too: the companion's own count, not both.
    expect(
      station({ tokens: "149", companions: ["149,0,0,0,1"] }).doublersOwned
    ).toBe(2);
  });

  it("adds the sources up", () => {
    const all = station({
      menagerie: boost(1),
      bundles: { ban_l: 1 },
      companions: ["149,0,0,0,1"],
      placed: [36],
    });
    expect(doublerCounts(all)).toEqual({ owned: 6, placed: 1, available: 5 });
  });

  it("available is never under 0", () => {
    const given = station({ placed: [36, 41] });
    expect(doublerCounts(given)).toEqual({ owned: 0, placed: 2, available: 0 });
  });

  it("a missing or malformed key counts as 0", () => {
    for (const menagerie of [undefined, "", "[[1,", "{}", "[]", boost(null)]) {
      expect(station({ menagerie }).doublersOwned).toBe(0);
    }
    expect(station({ menagerie: boost("x") }).doublersOwned).toBe(0);
    expect(station({ bundles: "[[" }).doublersOwned).toBe(0);
    expect(station({ companions: "149" }).doublersOwned).toBe(0);
    expect(
      parseSushiStation({ Sushi: sampleSave.data.Sushi })!.doublersOwned
    ).toBe(0);
  });
});
