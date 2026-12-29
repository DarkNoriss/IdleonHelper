import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import {
  fireplaceEffectBase,
  knowledgeBonusTotals,
  SUSHI_UPGRADE,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import type { SushiStationData } from "@/types/sushi-station";
import sampleSave from "../../../docs/game-data/sample-save.json";
import type { CycleSummary } from "./cycle-summary";
import {
  type CycleHistory,
  knowledgeRateFromSave,
  saveBoard,
} from "./knowledge-rate";
import { COOK_RATE_BUDGET, fuelGen, stationModelFromSave } from "./optimizer";
import { sparksTerm, upgradeTerms } from "./upgrade-terms";
import { candidateFor, positionOf, shopFromSave } from "./upgrades";

const ID = {
  sushiSlot: 0,
  hotSlot: 14,
  coldSlot: 15,
  milktoastSlot: 16,
} as const;

/** Fastburn Fuel I-V (ids 8-12) at level 0: a slow fuel generation. */
const FASTBURN_OFF: Record<number, number> = {
  8: 0,
  9: 0,
  10: 0,
  11: 0,
  12: 0,
};

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;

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

/** The Sample Save with every empty Slot holding a Cook-tier (36) sushi: Slots are the Bottleneck. */
const full = (levels: Record<number, number> = {}): SushiStationData => {
  const station = sample(levels);
  const sushi = structuredClone(station.rawSushiData) as number[][];
  sushi[1]!.forEach((plate, i) => {
    if (plate >= 0 && sushi[0]![i]! < 0) {
      sushi[0]![i] = 35;
    }
  });
  return { ...station, rawSushiData: sushi };
};

/** One Cycle half an hour ago that ended on `bottleneck`. */
const lastCycle = (bottleneck: CycleSummary["bottleneck"]): CycleHistory => ({
  now: NOW,
  summaries: [
    {
      ...({} as CycleSummary),
      start: NOW - 0.6 * HOUR,
      end: NOW - 0.5 * HOUR,
      bottleneck,
      creations: [],
    },
  ],
});

/** The candidate for one more level of row `id`, with every counted term. */
const pickOf = (
  station: SushiStationData,
  id: number,
  history?: CycleHistory
) =>
  candidateFor(
    shopFromSave(station),
    positionOf(id),
    undefined,
    upgradeTerms(station, history)
  )!;

/** The part of a pick's gain under `label`, 0 when it has none. */
const partOf = (pick: ReturnType<typeof pickOf>, label: string): number =>
  pick.parts.find((p) => p.label === label)?.gain ?? 0;

describe("Slots: valued through the Slots Bottleneck", () => {
  it("a Sushi Slot while Slots are the Bottleneck: Progress grows with the Slots, 99 to 100", () => {
    // 10 + 49 Sushi Slot + 20 Hot + 8 Cold + 12 Milktoast = 99 Slots.
    const pick = pickOf(
      sample({ [ID.sushiSlot]: 49 }),
      ID.sushiSlot,
      lastCycle("slots")
    );
    expect(partOf(pick, "Slots")).toBeCloseTo(Math.log(100 / 99), 12);
    expect(pick.gain).toBeCloseTo(Math.log(100 / 99), 12);
  });

  it("a Sushi Slot while fuel is the Bottleneck adds nothing", () => {
    const pick = pickOf(
      sample({ [ID.sushiSlot]: 49 }),
      ID.sushiSlot,
      lastCycle("fuel")
    );
    expect(pick.gain).toBe(0);
  });
});

/** Bucks per hour of a 1-based Tier before Plate, Fire and the currency multi (Tier 17 and up). */
const perTier = (tier: number): number => 2.31 ** (tier - 1);

/** The Sample Save's sushi, best first (`Sushi[0]` + 1). */
const SAMPLE_TIERS = [
  ...Array.from({ length: 14 }, () => 60),
  57,
  56,
  55,
  53,
  52,
  51,
  50,
  49,
  48,
  47,
  46,
  45,
  44,
  43,
  42,
  41,
  40,
  39,
  38,
  37,
  36,
  36,
  36,
  35,
  35,
];

describe("Plates: a Slot with a Plate effect is worth what the Plate adds", () => {
  it("a Hot Slot: the 21st best sushi moves onto a Hot Plate", () => {
    // 20 Hot Plates hold the 20 best sushi; every Fire is green, so the
    // Fire cancels. The Hot effect is 1 + 0.5 * slotEffectBase, and
    // slotEffectBase = 1 + Knowledge[8]/100 = 1.5521333 on the Sample Save.
    const hot = 1 + 0.5 * (1 + 55.213_333_333_333_34 / 100);
    const before =
      hot * SAMPLE_TIERS.slice(0, 20).reduce((s, t) => s + perTier(t), 0) +
      SAMPLE_TIERS.slice(20).reduce((s, t) => s + perTier(t), 0);
    const added = (hot - 1) * perTier(SAMPLE_TIERS[20]!);
    const pick = pickOf(
      sample({ [ID.hotSlot]: 19 }),
      ID.hotSlot,
      lastCycle("fuel")
    );
    expect(partOf(pick, "Plates")).toBeCloseTo(
      Math.log(1 + added / before),
      12
    );
  });

  it("a Hot Slot rates above a plain Sushi Slot while Slots are the Bottleneck", () => {
    const station = sample({ [ID.hotSlot]: 19, [ID.sushiSlot]: 49 });
    const hot = pickOf(station, ID.hotSlot, lastCycle("slots"));
    const plain = pickOf(station, ID.sushiSlot, lastCycle("slots"));
    expect(partOf(hot, "Slots")).toBeCloseTo(partOf(plain, "Slots"), 12);
    expect(hot.gain).toBeGreaterThan(plain.gain);
  });
});

describe("Plates: Cold and Milktoast add their daily Knowledge EXP", () => {
  it("a Milktoast Slot on a full Board: the new Slot holds a Cook of the Tier the Cook Script cooks (Tier 32 with the Wind, ADR 0015), parked last under it, and adds its EXP a day at Tier 32's worth", () => {
    const station = full({ [ID.milktoastSlot]: 11 });
    const levels = station.upgradeLevels;
    // A Milktoast Plate gives 1 * slotEffectBase * (1 + Q38/100) * (1 + K1/100)
    // EXP a day to the Tier on it (no Lithium: every Fire is green).
    const exp =
      (1 + 55.213_333_333_333_34 / 100) *
      (1 + upgradeQTY(SUSHI_UPGRADE.thirdDegreeSearing, levels, []) / 100) *
      (1 + 617.466_666_666_666_7 / 100);
    const worth = knowledgeRateFromSave(station).knowledge.worth(32);
    expect(worth).toBeGreaterThan(0);
    const pick = pickOf(station, ID.milktoastSlot);
    expect(partOf(pick, "Plates")).toBeCloseTo(exp * worth, 12);
  });

  it("a Cold and a Milktoast Slot rate above a plain Sushi Slot on a full Board", () => {
    const station = full({
      [ID.sushiSlot]: 49,
      [ID.coldSlot]: 7,
      [ID.milktoastSlot]: 11,
    });
    const plain = pickOf(station, ID.sushiSlot);
    expect(partOf(plain, "Slots")).toBeGreaterThan(0);
    for (const id of [ID.coldSlot, ID.milktoastSlot]) {
      const pick = pickOf(station, id);
      expect(partOf(pick, "Plates")).toBeGreaterThan(0);
      expect(pick.gain).toBeGreaterThan(plain.gain);
    }
  });

  it("with empty Slots to spare, the new Milktoast Slot is parked empty and adds nothing", () => {
    const pick = pickOf(
      sample({ [ID.milktoastSlot]: 11 }),
      ID.milktoastSlot,
      lastCycle("fuel")
    );
    expect(partOf(pick, "Plates")).toBe(0);
  });
});

describe("Wholesale Pricing: Δln of future costs", () => {
  it("level 315 to 316 divides every cost by 4.16 instead of 4.15", () => {
    const pick = pickOf(sample(), 36, lastCycle("fuel"));
    expect(pick.level).toBe(316);
    expect(partOf(pick, "cheaper upgrades")).toBeCloseTo(
      Math.log(4.16 / 4.15),
      12
    );
    expect(pick.gain).toBeCloseTo(Math.log(4.16 / 4.15), 12);
  });
});

const SHAKER = {
  salt: 17,
  pepper: 18,
  saffron: 19,
  shakeNBake: 20,
  bottomless: 21,
  sasaphrax: 22,
} as const;

/**
 * Uses a day per Shaker: 1 a day (Grid 188 unread), and a use is free with
 * chance min(0.6, (Q21 + Knowledge[5]) / 100); Knowledge[5] = 17.425 here.
 */
const usesPerDay = (bottomless: number): number =>
  1 / (1 - Math.min(0.6, (bottomless + 17.425) / 100));

/** Only Saffron owned, no Shake N' Bake: its uses pay hours of bucks. */
const saffronOnly = (levels: Record<number, number> = {}) =>
  sample({
    [SHAKER.salt]: 0,
    [SHAKER.pepper]: 0,
    [SHAKER.shakeNBake]: 0,
    ...levels,
  });

describe("Shakers: what their uses are worth (#222, #242)", () => {
  it("Sasaphrax Saffron 1 to 2: a Saffron use pays 3 hours of bucks instead of 2", () => {
    const u = usesPerDay(17);
    const pick = pickOf(saffronOnly(), SHAKER.sasaphrax, lastCycle("fuel"));
    expect(partOf(pick, "Shakers")).toBeCloseTo(
      Math.log(1 + (u * 3) / 24) - Math.log(1 + (u * 2) / 24),
      12
    );
  });

  it("Bottomless Shakers 17 to 18: one more percent of free uses", () => {
    const pick = pickOf(saffronOnly(), SHAKER.bottomless, lastCycle("fuel"));
    expect(partOf(pick, "Shakers")).toBeCloseTo(
      Math.log(1 + (usesPerDay(18) * 2) / 24) -
        Math.log(1 + (usesPerDay(17) * 2) / 24),
      12
    );
  });

  it("Saffron Shaker: owning it adds its uses' bucks", () => {
    const pick = pickOf(
      saffronOnly({ [SHAKER.saffron]: 0 }),
      SHAKER.saffron,
      lastCycle("fuel")
    );
    expect(partOf(pick, "Shakers")).toBeCloseTo(
      Math.log(1 + (usesPerDay(17) * 2) / 24),
      12
    );
  });

  it("Shake N' Bake 9 to 10 on a cap that holds hours of fuel: each use of Pepper and Saffron adds 1.9 hours of fuel instead of 1.81", () => {
    // Fastburn Fuel I-V at 0: the cap holds far more than 1.9 hours.
    const station = sample({
      [SHAKER.salt]: 0,
      [SHAKER.shakeNBake]: 9,
      ...FASTBURN_OFF,
    });
    const u = usesPerDay(17);
    const pick = pickOf(station, SHAKER.shakeNBake, lastCycle("fuel"));
    expect(partOf(pick, "Shakers")).toBeCloseTo(
      Math.log(1 + (2 * u * 1.9) / 24) - Math.log(1 + (2 * u * 1.81) / 24),
      12
    );
  });

  it("Shake N' Bake's fuel stops at the cap (#263): on the Sample Save the cap holds 0.28 hours of fuel, so 9 to 10 adds nothing", () => {
    const station = sample({ [SHAKER.salt]: 0, [SHAKER.shakeNBake]: 9 });
    const model = stationModelFromSave(station);
    expect(model.fuelCap / fuelGen(model, saveBoard(station))).toBeCloseTo(
      0.283,
      3
    );
    const pick = pickOf(station, SHAKER.shakeNBake, lastCycle("fuel"));
    expect(partOf(pick, "Shakers")).toBe(0);
  });

  it("Shake N' Bake adds nothing while Slots are the Bottleneck: the fuel would not be used", () => {
    const station = sample({ [SHAKER.salt]: 0, [SHAKER.shakeNBake]: 9 });
    const pick = pickOf(station, SHAKER.shakeNBake, lastCycle("slots"));
    expect(partOf(pick, "Shakers")).toBe(0);
  });

  it("Salt Shaker: its lifts add Progress", () => {
    const pick = pickOf(
      sample({ [SHAKER.salt]: 0, [SHAKER.shakeNBake]: 0 }),
      SHAKER.salt,
      lastCycle("fuel")
    );
    expect(partOf(pick, "Shakers")).toBeGreaterThan(0);
  });

  it("Pepper Shaker without Shake N' Bake adds nothing: a Perfecto is worth nothing (spec #227)", () => {
    const pick = pickOf(
      sample({ [SHAKER.pepper]: 0, [SHAKER.shakeNBake]: 0 }),
      SHAKER.pepper,
      lastCycle("fuel")
    );
    expect(pick.gain).toBe(0);
  });

  it("with no Shaker owned, Bottomless Shakers adds nothing", () => {
    const pick = pickOf(
      sample({ [SHAKER.salt]: 0, [SHAKER.pepper]: 0, [SHAKER.saffron]: 0 }),
      SHAKER.bottomless,
      lastCycle("fuel")
    );
    expect(pick.gain).toBe(0);
  });
});

describe("Sparks: what purple Fires add (ADR 0022)", () => {
  const POTASSIUM = SUSHI_UPGRADE.potassiumFirelighter;

  /** The Save with `sparks` Sparks, its Knowledge levels kept or all 0. */
  const sparked = (
    sparks: number,
    knowledge: "kept" | "none" = "kept"
  ): SushiStationData => {
    const station = parseSushiStation(sampleSave)!;
    const sushi = structuredClone(station.rawSushiData) as number[][];
    sushi[4]![2] = sparks;
    if (knowledge === "none") {
      sushi[7] = sushi[7]!.map(() => 0);
    }
    return { ...station, sparks, rawSushiData: sushi };
  };

  /** Potassium Firelighter's candidate, with Research 68 to open its row. */
  const potassiumPick = (station: SushiStationData) =>
    candidateFor(
      { ...shopFromSave(station), gate: { level: 68 } },
      positionOf(POTASSIUM),
      undefined,
      upgradeTerms(station)
    )!;

  /** `ln` of green's bucks multi with `k` purple Fires' Sparks over its multi now. */
  const greenGain = (station: SushiStationData, k: number): number => {
    const totals = knowledgeBonusTotals(station.rawSushiData);
    const now = fireplaceEffectBase(totals, station.sparks);
    const then = fireplaceEffectBase(totals, station.sparks + k * 86_400);
    return Math.log((1 + 1.5 * then) / (1 + 1.5 * now));
  };

  it("Potassium Firelighter on a Save with no Sparks and no Knowledge: one purple Fire, green's x2.5 bucks become x2.62", () => {
    const station = sparked(0, "none");
    const pick = potassiumPick(station);
    expect(pick.buys.map((b) => b.id)).toEqual([POTASSIUM]);
    expect(pick.parts.map((p) => p.label)).toEqual(["Sparks"]);
    // Every Fire of the Sample Save is green, so all its bucks gain.
    expect(greenGain(station, 1)).toBeCloseTo(Math.log(2.6233 / 2.5), 4);
    expect(partOf(pick, "Sparks")).toBeGreaterThanOrEqual(
      greenGain(station, 1) - 1e-9
    );
    expect(partOf(pick, "Sparks")).toBeLessThan(greenGain(station, 1) * 1.1);
  });

  it("on the Sample Save (Knowledge[9] 19.5): about 5.1 %, the bucks of one purple Fire's Sparks", () => {
    const station = sparked(0);
    expect(partOf(potassiumPick(station), "Sparks")).toBeCloseTo(
      greenGain(station, 1),
      3
    );
  });

  it("shrinks as the Save's Sparks grow: 0 Sparks against 1e8", () => {
    const fresh = partOf(potassiumPick(sparked(0)), "Sparks");
    const rich = partOf(potassiumPick(sparked(1e8)), "Sparks");
    expect(fresh).toBeGreaterThan(0);
    expect(rich).toBeGreaterThanOrEqual(0);
    expect(rich).toBeLessThan(fresh / 10);
  });

  it("is 0 for a row that does not change the purple Fires", () => {
    const station = sparked(0);
    const term = sparksTerm(station);
    const levels = [...station.upgradeLevels];
    const more = [...levels];
    more[SHAKER.bottomless] = (more[SHAKER.bottomless] ?? 0) + 1;
    expect(term.gain(levels, more)).toBe(0);
    // With Potassium owned on both sides, the purple Fires stay as they are.
    const owned = [...levels];
    owned[POTASSIUM] = 1;
    const ownedMore = [...owned];
    ownedMore[SHAKER.bottomless] = (ownedMore[SHAKER.bottomless] ?? 0) + 1;
    expect(term.gain(owned, ownedMore)).toBe(0);
  });
});
