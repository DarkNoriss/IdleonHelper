import { describe, expect, it } from "bun:test";
import sampleSave from "../../docs/game-data/sample-save.json";
import {
  dailyPlateExp,
  KNOWLEDGE_CAT_VALUE,
  knowledgeBonusTotals,
  knowledgeExpPerCreation,
  knowledgeXpReq,
  pendingKnowledgeLevels,
  TIER_TO_KNOWLEDGE_CAT,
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
      knowledgeExpPerCreation(upgrades({ 37: 10 }), noKnowledge, false, 1)
    ).toBe(0);
  });

  it("is 1 EXP with Seared Knowledge alone, x2 in a Lithium column at base Fire effects", () => {
    const owned = upgrades({ 13: 1 });
    expect(knowledgeExpPerCreation(owned, noKnowledge, false, 1)).toBe(1);
    expect(knowledgeExpPerCreation(owned, noKnowledge, true, 1)).toBe(2);
  });

  it("multiplies 2nd Degree (1 + Q/10), 3rd Degree (1 + Q/100), Lithium (1 + Fire effect base) and Knowledge EXP (1 + K1/100)", () => {
    const owned = upgrades({ 13: 1, 37: 20, 38: 50 });
    const knowledge = [...noKnowledge];
    knowledge[1] = 100;
    // 3 * 1.5 * 2.5 * 2
    expect(knowledgeExpPerCreation(owned, knowledge, true, 1.5)).toBeCloseTo(
      22.5,
      9
    );
    expect(knowledgeExpPerCreation(owned, knowledge, false, 1.5)).toBeCloseTo(
      9,
      9
    );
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
      noKnowledge,
      1
    );
    expect(exp[4]).toBe(2);
  });
});
