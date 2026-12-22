import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import {
  SUSHI_UPGRADE,
  TIER_TO_KNOWLEDGE_CAT,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import type { SushiStationData } from "@/types/sushi-station";
import sampleSave from "../../../docs/game-data/sample-save.json";
import type { CycleSummary } from "./cycle-summary";
import { knowledgeModelFromSave } from "./knowledge";
import {
  type CycleHistory,
  creationsFromCooks,
  knowledgeRateFromSave,
  slotsAreTheBottleneck,
} from "./knowledge-rate";
import { COOK_RATE_BUDGET } from "./optimizer";
import { candidateFor, positionOf, shopFromSave } from "./upgrades";

const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;

/**
 * The Sample Save's station with some upgrade levels (by id) changed, in the
 * limited mode's Cook rate budget (#267): the ADR 0015 figures (c* - 4).
 */
const sample = (levels: Record<number, number> = {}): SushiStationData => {
  const station = parseSushiStation(sampleSave)!;
  const upgradeLevels = [...station.upgradeLevels];
  for (const [id, level] of Object.entries(levels)) {
    upgradeLevels[Number(id)] = level;
  }
  return { ...station, upgradeLevels, cookRateBudget: COOK_RATE_BUDGET };
};

/** A Cycle summary of `hours` ending `endsAgo` hours before NOW. */
const cycle = (
  endsAgo: number,
  creations: { tier: number; count: number }[],
  bottleneck: CycleSummary["bottleneck"] = "fuel",
  hours = 0.1
): CycleSummary => ({
  start: NOW - (endsAgo + hours) * HOUR,
  end: NOW - endsAgo * HOUR,
  result: "done",
  progressBefore: 0,
  progressAfter: 0,
  highestTier: 40,
  newTiers: [],
  bestComboBefore: 0,
  bestComboAfter: 0,
  cycleCombo: null,
  bucks: 0,
  bucksPerHour: 0,
  fuel: 0,
  bottleneck,
  cooks: 0,
  merges: 0,
  windLifts: 0,
  saltLifts: 0,
  creations,
  upgradesBought: [],
  fireChanges: [],
  slotMoves: { done: 0, deferred: 0 },
  shakersUsed: [],
  unreadable: [],
  knowledgeLevels: [],
  hold: null,
  nextCycleAt: 0,
  nextCycleWhy: "",
});

/** A day of Cycles, one an hour, each making `creations`. */
const day = (
  creations: { tier: number; count: number }[],
  bottleneck: CycleSummary["bottleneck"] = "fuel"
): CycleHistory => ({
  now: NOW,
  summaries: Array.from({ length: 25 }, (_, h) =>
    cycle(24.5 - h, creations, bottleneck)
  ),
});

const tiersOf = (cat: number): number[] =>
  Array.from({ length: 64 }, (_, i) => i + 1).filter(
    (tier) => (TIER_TO_KNOWLEDGE_CAT[tier - 1] ?? 0) === cat
  );

describe("Knowledge rate: Creations per hour", () => {
  it("without Cycle summaries and with the Wind: Cooks per hour at the Wind's Cook tier (32, c* - 4) and one Merge per Cook at Tier 33", () => {
    const station = sample();
    const cooks = creationsFromCooks(station);
    expect([...cooks.keys()]).toEqual([32, 33]);
    // Within the Cook rate budget of 120 an hour (ADR 0015).
    expect(cooks.get(32)).toBeCloseTo(106.4, 0);
    expect(cooks.get(33)).toBe(cooks.get(32));
  });

  it("without Cycle summaries: Cooks per hour at the Cook tier (36) and one Merge per Cook at Tier 37 (no Wind)", () => {
    // Heat of the East Wind (id 29) not owned.
    const station = sample({ 29: 0 });
    const cooks = creationsFromCooks(station);
    expect([...cooks.keys()]).toEqual([36, 37]);
    // 1.45e11 fuel/h over 1.53e10 per Tier 36 Cook (Sample Save).
    expect(cooks.get(36)).toBeCloseTo(9.46, 2);
    expect(cooks.get(37)).toBe(cooks.get(36));
    expect(knowledgeRateFromSave(station).source).toBe("cooks");
  });

  it("from the last 24 h of Cycle summaries: Creations over 24 h", () => {
    const station = sample();
    const rate = knowledgeRateFromSave(station, day([{ tier: 28, count: 10 }]));
    expect(rate.source).toBe("cycle summaries");
    // 24 Cycles ended in the window, 10 Tier 28 Creations each: 10 an hour.
    const { worth, expPerCreation } = rate.knowledge;
    expect(rate.rate(station.upgradeLevels)).toBeCloseTo(
      10 * expPerCreation(false) * worth(28),
      15
    );
  });

  it("summaries reaching back less than 24 h fall back to Cooks", () => {
    const history: CycleHistory = {
      now: NOW,
      summaries: [cycle(1, [{ tier: 28, count: 1000 }])],
    };
    expect(knowledgeRateFromSave(sample(), history).source).toBe("cooks");
  });

  it("twice the Creations, twice the rate", () => {
    const station = sample();
    const one = knowledgeRateFromSave(station, day([{ tier: 28, count: 5 }]));
    const two = knowledgeRateFromSave(station, day([{ tier: 28, count: 10 }]));
    expect(two.rate(station.upgradeLevels)).toBeCloseTo(
      2 * one.rate(station.upgradeLevels),
      15
    );
  });
});

/** 2nd Degree Searing's base EXP, `1 + Q/10`. */
const base = (l: number[]) =>
  1 + upgradeQTY(SUSHI_UPGRADE.secondDegreeSearing, l, []) / 10;

/** A row's gain with the Knowledge rate's term. */
const gainOf = (
  station: SushiStationData,
  id: number,
  history?: CycleHistory
): number => {
  const rate = knowledgeRateFromSave(station, history);
  const pick = candidateFor(shopFromSave(station), positionOf(id), undefined, [
    rate.term,
  ]);
  return pick?.gain ?? Number.NaN;
};

describe("Knowledge rate: the upgrades it scores", () => {
  it("Seared Knowledge: from no EXP to the rate", () => {
    const station = sample({ [SUSHI_UPGRADE.searedKnowledge]: 0 });
    const rate = knowledgeRateFromSave(station);
    expect(rate.rate(station.upgradeLevels)).toBe(0);
    const owned = [...station.upgradeLevels];
    owned[SUSHI_UPGRADE.searedKnowledge] = 1;
    expect(rate.rate(owned)).toBeGreaterThan(0);
    expect(gainOf(station, SUSHI_UPGRADE.searedKnowledge)).toBeCloseTo(
      24 * rate.rate(owned),
      12
    );
  });

  it("2nd Degree Searing: base 1 + Q/10 grows, the rate with it", () => {
    const station = sample();
    const rate = knowledgeRateFromSave(station);
    const levels = station.upgradeLevels;
    const next = [...levels];
    next[SUSHI_UPGRADE.secondDegreeSearing] =
      (levels[SUSHI_UPGRADE.secondDegreeSearing] ?? 0) + 1;
    const knowledgeGain =
      24 * rate.rate(levels) * (base(next) / base([...levels]) - 1);
    expect(knowledgeGain).toBeGreaterThan(0);
    // It adds nothing to bucks or Progress per hour: its gain is the Knowledge part.
    expect(gainOf(station, SUSHI_UPGRADE.secondDegreeSearing)).toBeCloseTo(
      knowledgeGain,
      12
    );
  });

  it("Lithium Firelighter: only while Slots are the Bottleneck", () => {
    const station = sample({ [SUSHI_UPGRADE.lithiumFirelighter]: 0 });
    const made = [{ tier: 36, count: 10 }];
    expect(
      gainOf(station, SUSHI_UPGRADE.lithiumFirelighter, day(made, "fuel"))
    ).toBe(0);
    expect(
      gainOf(station, SUSHI_UPGRADE.lithiumFirelighter, day(made, "slots"))
    ).toBeGreaterThan(0);
  });

  it("Knowledge EXP levels get a worth through the rate", () => {
    const station = sample();
    const plain = knowledgeModelFromSave(station);
    const { knowledge } = knowledgeRateFromSave(station);
    for (const tier of tiersOf(1)) {
      expect(plain.worth(tier)).toBe(0);
      expect(knowledge.worth(tier)).toBeGreaterThan(0);
    }
    // The other Tiers keep their worth.
    expect(knowledge.worth(28)).toBe(plain.worth(28));
  });
});

describe("whether Slots are the Bottleneck", () => {
  const FILL_HOLD: CycleSummary["hold"] = {
    kind: "fill",
    holding: true,
    filled: 100,
    owned: 100,
    plannedCombo: null,
    record: 0,
  };
  const history = (hold: CycleSummary["hold"]): CycleHistory => ({
    now: NOW,
    summaries: [{ ...cycle(1, [], "slots"), hold }],
  });
  /** No Cook rate budget: the default. */
  const free = (levels: Record<number, number> = {}): SushiStationData => ({
    ...sample(levels),
    cookRateBudget: null,
  });

  it("never under the Fill hold with no Cook rate budget, whatever a kept summary says (ADR 0052)", () => {
    expect(slotsAreTheBottleneck(free(), history(FILL_HOLD))).toBe(false);
  });

  it("as the last summary says in the limited mode, and with no Fill hold (Push tier)", () => {
    expect(slotsAreTheBottleneck(sample(), history(FILL_HOLD))).toBe(true);
    expect(slotsAreTheBottleneck(free(), history(null))).toBe(true);
  });

  it("with no summary, a full Board with fuel: Slots without the Wind, fuel with it", () => {
    const full = (station: SushiStationData): SushiStationData => {
      const sushi = structuredClone(station.rawSushiData) as number[][];
      sushi[0] = sushi[0]!.map((t, i) => (sushi[1]![i]! >= 0 ? 35 : t));
      return { ...station, rawSushiData: sushi };
    };
    expect(slotsAreTheBottleneck(full(free({ 29: 0 })), undefined)).toBe(true);
    expect(slotsAreTheBottleneck(full(free()), undefined)).toBe(false);
  });
});
