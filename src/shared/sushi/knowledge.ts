/**
 * Knowledge in the Cook Script's objective (ADR 0013, #245, #249): the Knowledge worth
 * of each Tier from a Save, the EXP a Creation gives, and the objective term
 * that turns a plan's Creations into Progress at the Bonus horizon.
 *
 * @see docs/game-data/sushi-station.md
 */
import {
  computeOrangeFireSum,
  computeUniqueSushi,
  fuelCapacity,
  fuelGenPerHr,
  KNOWLEDGE_TIERS,
  knowledgeBonusTotals,
  knowledgeExpPerCreation,
  knowledgeXpReq,
  pendingKnowledgeLevels,
  SUSHI_UPGRADE,
  totalBucksPerHr,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import type { SushiStationData } from "@/types/sushi-station";
import { COLUMNS } from "./board";
import {
  BONUS_HORIZON_HOURS,
  FIRE,
  fireEffectBaseOf,
  lnRatio,
  type ObjectiveTerm,
} from "./optimizer";
import type { Creation } from "./rules";

export { BONUS_HORIZON_HOURS } from "./optimizer";

/**
 * A fuel cap gain counts through the Cook-tier rule: 1.83x more cap buys one
 * Cook tier more, which turns fuel into 1.09x more Progress (ADR 0013).
 */
export const FUEL_CAP_WEIGHT = Math.log(1.09) / Math.log(1.83);

/** Tier 58 (0-based 57): its "x faster Fuel generation" is never read by the game. */
const UNREAD_TIER = 57;

export type KnowledgeModel = {
  /** Category totals (`KnowledgeBonusTOT`) of the Save. */
  readonly totals: readonly number[];
  readonly fireEffectBase: number;
  /**
   * Knowledge worth of 1-based `tier`: the next level's gain in
   * `ln(bucks per hour) + ln(Progress per hour)` per EXP it needs.
   */
  readonly worth: (tier: number) => number;
  /** EXP one Creation gives, in a Lithium (pink) column or not. */
  readonly expPerCreation: (lithium: boolean) => number;
};

/**
 * Progress multiplier of the Cook bonus: `pct` % chance of one Tier more
 * doubles a Cook's Progress, past 100 % one more Tier is certain.
 */
const cookBonusFactor = (pct: number): number => {
  const p = Math.max(0, pct) / 100;
  const whole = Math.floor(p);
  return 2 ** whole * (1 + (p - whole));
};

/** The Cook bonus in %: Quality Freshness and Knowledge category 2. */
const cookBonusPct = (
  station: SushiStationData,
  totals: readonly number[]
): number =>
  upgradeQTY(
    SUSHI_UPGRADE.qualityFreshness,
    station.upgradeLevels,
    station.doubledUpgrades
  ) + (totals[2] ?? 0);

/**
 * The most Tiers a Cook can come out above the Cook tier: one per whole
 * 100 % of the Cook bonus, and one more for a part left over.
 */
export const cookBonusTiers = (station: SushiStationData): number =>
  Math.ceil(
    Math.max(
      0,
      cookBonusPct(station, knowledgeBonusTotals(station.rawSushiData))
    ) / 100
  );

type Sushi = number[][];

/** The parts of `ln(bucks/h) + ln(Progress/h)` Knowledge moves, for one Save state. */
const stationTerms = (
  sushi: Sushi,
  station: SushiStationData
): readonly number[] => {
  const levels = station.upgradeLevels;
  const doubled = station.doubledUpgrades;
  const totals = knowledgeBonusTotals(sushi);
  const fireBase = fireEffectBaseOf(totals, station.sparks);
  return [
    totalBucksPerHr(
      sushi,
      levels,
      doubled,
      computeUniqueSushi(sushi),
      totals,
      station.externalSources
    ),
    // Cheaper upgrades: the same bucks buy `1 + K6/100` more.
    1 + (totals[6] ?? 0) / 100,
    fuelGenPerHr(
      levels,
      doubled,
      sushi,
      totals,
      computeOrangeFireSum(sushi, fireBase),
      station.hasBundleV
    ),
    cookBonusFactor(cookBonusPct(station, totals)),
    fuelCapacity(levels, doubled, totals, station.hasBundleV),
  ];
};

const WEIGHTS = [1, 1, 1, 1, FUEL_CAP_WEIGHT];

/**
 * What the Knowledge of `after` adds over that of `before`, in
 * `ln(bucks per hour) + ln(Progress per hour)`: two `Sushi` documents of one
 * station, at the station's own Upgrades and Doublers. A level may be a
 * fraction (the EXP banked towards the next).
 */
export const knowledgeGain = (
  after: Sushi,
  before: Sushi,
  station: SushiStationData
): number => {
  const a = stationTerms(after, station);
  const b = stationTerms(before, station);
  return WEIGHTS.reduce((sum, w, i) => sum + w * lnRatio(a[i]!, b[i]!), 0);
};

/**
 * Knowledge worth of every Tier from the Save (ADR 0013): each level's gain
 * runs through the station's own formulas, so bucks (0), Cook +1 (2), fuel cap
 * (3), fuel gen (4, and 7 for Tiers 28, 37 and 46), cheaper upgrades (6),
 * Plate (8) and Fire (9) effects count, and free Shaker (5), Perfecto (10)
 * and Tier 58 come out 0. Knowledge EXP (1) counts through the Knowledge
 * rate (#253): with `expRate` (the Knowledge rate at some category totals) a
 * level is worth `horizon x Δ rate`; without it, 0. A Tier not yet discovered
 * is valued as discovered: the Creation that earns its EXP discovers it.
 */
export const knowledgeModelFromSave = (
  station: SushiStationData,
  expRate?: {
    readonly rate: (totals: readonly number[]) => number;
    readonly horizonHours: number;
  }
): KnowledgeModel => {
  const base = structuredClone(station.rawSushiData) as Sushi;
  const totals = knowledgeBonusTotals(base);
  const fireEffectBase = fireEffectBaseOf(totals, station.sparks);
  const worths = Array.from({ length: KNOWLEDGE_TIERS }, (_, t) => {
    if (t === UNREAD_TIER) {
      return 0;
    }
    const before = structuredClone(base);
    for (const i of [5, 7]) {
      before[i] ??= [];
    }
    before[5]![t] = Math.max(0, Number(before[5]![t] ?? 0) || 0);
    const level = Number(before[7]![t] ?? 0) || 0;
    before[7]![t] = level;
    const after = structuredClone(before);
    after[7]![t] = level + 1;
    let gain = knowledgeGain(after, before, station);
    if (expRate !== undefined) {
      const totalsAfter = knowledgeBonusTotals(after);
      if (totalsAfter[1] !== totals[1]) {
        gain +=
          expRate.horizonHours *
          (expRate.rate(totalsAfter) -
            expRate.rate(knowledgeBonusTotals(before)));
      }
    }
    return gain / knowledgeXpReq(level);
  });
  return {
    totals,
    fireEffectBase,
    worth: (tier) => worths[tier - 1] ?? 0,
    expPerCreation: (lithium) =>
      knowledgeExpPerCreation(
        station.upgradeLevels,
        station.doubledUpgrades,
        totals,
        lithium,
        fireEffectBase
      ),
  };
};

/**
 * Knowledge in the Cook Script's objective (ADR 0013): each Creation of the plan earns
 * its EXP (doubled or more in a Lithium column) times its Tier's worth, turned
 * into Progress at `Progress per hour x Bonus horizon`.
 */
export const knowledgeTerm = (
  knowledge: Pick<KnowledgeModel, "worth" | "expPerCreation">,
  progressPerHour: number,
  horizonHours: number = BONUS_HORIZON_HOURS
): ObjectiveTerm => {
  const scale = progressPerHour * horizonHours;
  const exp = [knowledge.expPerCreation(false), knowledge.expPerCreation(true)];
  return (node) => {
    let gain = 0;
    for (const step of node.steps) {
      const fires = step.prediction.fires;
      for (const c of step.creations) {
        const lithium = fires[c.position % COLUMNS] === FIRE.lithium;
        gain += exp[lithium ? 1 : 0]! * knowledge.worth(c.tier);
      }
    }
    return gain * scale;
  };
};

/** Levels a Tier (1-based) gains when the Knowledge tab opens. */
export type KnowledgeLevels = {
  readonly tier: number;
  readonly levels: number;
};

/**
 * The Knowledge EXP of `creations`, per 0-based Tier: each Creation gives its
 * Tier `expPerCreation`, the Lithium amount under a pink Fire (`fires` by column).
 */
export const creationExp = (
  creations: readonly Creation[],
  fires: readonly number[],
  expPerCreation: (lithium: boolean) => number
): number[] => {
  const exp = Array.from({ length: KNOWLEDGE_TIERS }, () => 0);
  for (const c of creations) {
    if (c.tier >= 1 && c.tier <= KNOWLEDGE_TIERS) {
      exp[c.tier - 1]! += expPerCreation(
        fires[c.position % COLUMNS] === FIRE.lithium
      );
    }
  }
  return exp;
};

/** Each Tier's banked Knowledge EXP (`Sushi[6]`) and level (`Sushi[7]`), by 0-based Tier. */
export type KnowledgeBank = {
  readonly exp: readonly number[];
  readonly levels: readonly number[];
};

/** The Knowledge bank the Save holds. */
export const knowledgeBank = (station: SushiStationData): KnowledgeBank => {
  const sushi = (
    Array.isArray(station.rawSushiData) ? station.rawSushiData : []
  ) as readonly (readonly unknown[] | undefined)[];
  const of = (i: number): number[] =>
    Array.from(
      { length: KNOWLEDGE_TIERS },
      (_, t) => Number(sushi[i]?.[t]) || 0
    );
  return { exp: of(6), levels: of(7) };
};

/**
 * The Knowledge levels pending (#251, ADR 0013): the banked EXP plus
 * `extraExp` (per 0-based Tier, the Cook Script's own Creations since the bank) against
 * each Tier's level. The game takes them only while the Knowledge tab is open.
 */
export const pendingKnowledge = (
  bank: KnowledgeBank,
  extraExp: readonly number[] = []
): KnowledgeLevels[] => {
  const out: KnowledgeLevels[] = [];
  for (let t = 0; t < KNOWLEDGE_TIERS; t++) {
    const levels = pendingKnowledgeLevels(
      (bank.exp[t] ?? 0) + (extraExp[t] ?? 0),
      bank.levels[t] ?? 0
    );
    if (levels > 0) {
      out.push({ tier: t + 1, levels });
    }
  }
  return out;
};

/**
 * The bank with `extraExp` added and, when `take`, every pending level taken
 * as the open Knowledge tab takes them: one level's price at a time.
 */
export const levelsTaken = (
  bank: KnowledgeBank,
  extraExp: readonly number[] = [],
  take = true
): KnowledgeBank => {
  const exp: number[] = [];
  const levels: number[] = [];
  for (let t = 0; t < KNOWLEDGE_TIERS; t++) {
    let e = (bank.exp[t] ?? 0) + (extraExp[t] ?? 0);
    let lv = bank.levels[t] ?? 0;
    if (take) {
      while (e >= knowledgeXpReq(lv)) {
        e -= knowledgeXpReq(lv);
        lv++;
      }
    }
    exp.push(e);
    levels.push(lv);
  }
  return { exp, levels };
};
