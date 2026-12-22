// A Doubler (`Spelunk[52]`) counts its Upgrade twice wherever the game asks
// `UpgradeQTY` (#384); docs/game-data/sushi-station.md, "Doublers".
import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import type { SushiStationData } from "@/types/sushi-station";
import sampleSave from "../../../docs/game-data/sample-save.json";
import { cookBonusTiers, knowledgeModelFromSave } from "./knowledge";
import { knowledgeRateFromSave, saveBoard } from "./knowledge-rate";
import { COOK_RATE_BUDGET, stationModelFromSave } from "./optimizer";
import { shakerFuelOf } from "./shakers";
import { upgradeTerms } from "./upgrade-terms";
import {
  candidateFor,
  positionOf,
  saffronBucks,
  shopFromSave,
} from "./upgrades";

/** The Sample Save with some upgrade levels (by id) and Doublers placed. */
const sample = (
  doubledUpgrades: number[] = [],
  levels: Record<number, number> = {}
): SushiStationData => {
  const station = parseSushiStation(sampleSave)!;
  const upgradeLevels = [...station.upgradeLevels];
  for (const [id, level] of Object.entries(levels)) {
    upgradeLevels[Number(id)] = level;
  }
  return { ...station, upgradeLevels, doubledUpgrades };
};

/** The part under `label` of one more level of row `id`, every term counted. */
const partOf = (station: SushiStationData, id: number, label: string): number =>
  candidateFor(
    shopFromSave(station),
    positionOf(id),
    undefined,
    upgradeTerms(station)
  )!.parts.find((p) => p.label === label)?.gain ?? 0;

describe("a Doubler in the readers of the Save", () => {
  it("raises the max Cook tier: Superior Sushi Skillz Lv 10 cooks up to Tier 21", () => {
    expect(stationModelFromSave(sample([], { 6: 10 })).maxCookTier).toBe(11);
    expect(stationModelFromSave(sample([6], { 6: 10 })).maxCookTier).toBe(21);
  });

  it("raises the fuel cap and the fuel generation", () => {
    const plain = stationModelFromSave(sample());
    const doubled = stationModelFromSave(sample([4, 12]));
    // Q1..Q5 = 4,365,550 %, of it Fuel Capacity IV (Lv 328) 3,280,000 %.
    expect(doubled.fuelCap / plain.fuelCap).toBeCloseTo(
      7_645_650 / 4_365_650,
      9
    );
    // Q8..Q12 = 6,770,140 %, of it Fastburn Fuel V (Lv 192) 4,800,000 %.
    expect(doubled.fuelGenBase / plain.fuelGenBase).toBeCloseTo(
      11_570_240 / 6_770_240,
      9
    );
  });

  it("Quality Freshness: 60 % twice is over 100 %, so a Cook can come out 2 Tiers up", () => {
    expect(cookBonusTiers(sample([], { 7: 60 }))).toBe(1);
    expect(cookBonusTiers(sample([7], { 7: 60 }))).toBe(2);
  });

  it("Knowledge: a Creation's EXP and the Knowledge rate", () => {
    const levels = { 13: 1, 37: 20 };
    // In the limited mode the Save's Cooks alone give a Knowledge rate.
    const limited = (doubled: number[]) => ({
      ...sample(doubled, levels),
      cookRateBudget: COOK_RATE_BUDGET,
    });
    const plain = limited([]);
    const doubled = limited([37]);
    // (1 + 2 * 20/10) / (1 + 20/10)
    expect(
      knowledgeModelFromSave(doubled).expPerCreation(false) /
        knowledgeModelFromSave(plain).expPerCreation(false)
    ).toBeCloseTo(5 / 3, 9);
    expect(
      knowledgeRateFromSave(doubled).rate(doubled.upgradeLevels) /
        knowledgeRateFromSave(plain).rate(plain.upgradeLevels)
    ).toBeCloseTo(5 / 3, 9);
  });

  it("Shake N' Bake: twice the chance of 10 h of fuel", () => {
    const of = (station: SushiStationData) =>
      shakerFuelOf(
        station.upgradeLevels,
        station.doubledUpgrades,
        stationModelFromSave(station),
        saveBoard(station),
        0
      ).shakeNBake;
    expect(of(sample([], { 20: 7 }))).toBe(7);
    expect(of(sample([20], { 20: 7 }))).toBe(14);
  });

  it("Sasaphrax Saffron: one Saffron use pays 1 + 2L hours, 29 at Lv 14", () => {
    const plain = sample([], { 22: 14 });
    const doubled = sample([22], { 22: 14 });
    expect(
      saffronBucks(doubled, doubled.upgradeLevels) /
        saffronBucks(plain, plain.upgradeLevels)
    ).toBeCloseTo(29 / 15, 9);
  });
});

describe("a Doubler in the shop's picks", () => {
  it("one more level of a doubled Wholesale Pricing adds 2 %, not 1 %", () => {
    expect(partOf(sample([], { 36: 50 }), 36, "cheaper upgrades")).toBeCloseTo(
      Math.log(1.51 / 1.5),
      9
    );
    expect(
      partOf(sample([36], { 36: 50 }), 36, "cheaper upgrades")
    ).toBeCloseTo(Math.log(2.02 / 2), 9);
  });

  it("one more level of a doubled Sasaphrax Saffron adds 2 hours a Saffron use", () => {
    // Bottomless Shakers at 0: free uses come from Knowledge[5] = 17.425 alone.
    const levels = { 19: 1, 21: 0, 22: 5 };
    const free = 0.17425;
    const day = (hours: number) => Math.log1p(hours / (1 - free) / 24);
    expect(partOf(sample([], levels), 22, "Shakers")).toBeCloseTo(
      day(7) - day(6),
      9
    );
    expect(partOf(sample([22], levels), 22, "Shakers")).toBeCloseTo(
      day(13) - day(11),
      9
    );
  });

  it("one more level of a doubled Bottomless Shakers adds 2 % of free uses", () => {
    // Saffron alone, 2 hours of bucks a use; Q21 goes 10 to 12 %, not 5 to 6 %.
    const levels = { 17: 0, 18: 0, 19: 1, 20: 0, 21: 5, 22: 1 };
    const day = (bottomless: number) =>
      Math.log1p(2 / (1 - (bottomless + 17.425) / 100) / 24);
    expect(partOf(sample([21], levels), 21, "Shakers")).toBeCloseTo(
      day(12) - day(10),
      9
    );
  });

  it("one more level of a doubled Shake N' Bake adds 0.18 hours of fuel a use", () => {
    // Pepper alone; Fastburn Fuel at 0, so the cap holds hours of fuel.
    const levels = {
      8: 0,
      9: 0,
      10: 0,
      11: 0,
      12: 0,
      17: 0,
      18: 1,
      19: 0,
      20: 4,
      21: 0,
    };
    const day = (hours: number) => Math.log1p(hours / (1 - 0.17425) / 24);
    // 1 + 9 * Q/100 hours at Q = 8 and 10.
    expect(partOf(sample([20], levels), 20, "Shakers")).toBeCloseTo(
      day(1.9) - day(1.72),
      9
    );
  });

  it("a doubled Customer Surcharge I gains more bucks/hr per level", () => {
    expect(partOf(sample([30]), 30, "bucks/hr")).toBeGreaterThan(
      partOf(sample(), 30, "bucks/hr")
    );
  });
});
