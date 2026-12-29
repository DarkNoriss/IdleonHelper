/**
 * The Knowledge rate (ADR 0013, #253): the Knowledge worth earned per hour,
 * EXP per hour per Tier times its Knowledge worth. The upgrade optimizer adds
 * `Bonus horizon x Δ Knowledge rate` to a row's gain, so Seared Knowledge,
 * 2nd and 3rd Degree Searing, Lithium Firelighter and (through the Knowledge
 * worth) the Knowledge EXP levels get a score.
 *
 * Creations per hour come from the last 24 h of Cycle summaries when they
 * cover that window; else from Cooks per hour (fuel generation over the Cook
 * cost) with one Merge per Cook, at the Cook tier and the Tier above.
 *
 * @see docs/game-data/sushi-station.md
 */
import {
  knowledgeExpPerCreation,
  SUSHI_UPGRADE,
  upgradeOwned,
} from "@/parsers/sushi-station-formulas";
import type { SushiStationData } from "@/types/sushi-station";
import { type Board, boardFromSave, COLUMNS } from "./board";
import type { CycleSummary } from "./cycle-summary";
import {
  BONUS_HORIZON_HOURS,
  type KnowledgeModel,
  knowledgeModelFromSave,
} from "./knowledge";
import {
  bottleneck,
  cooksPerHourOf,
  emptySlots,
  FIRE,
  fireEffectBaseOf,
  fuelCost,
  fuelGen,
  greenColumns,
  autoCookTier,
  type StationModel,
  stationModelFromSave,
} from "./optimizer";
import type { UpgradeTerm } from "./upgrades";

/** The Creations of this many hours of Cycle summaries make the rate. */
export const KNOWLEDGE_RATE_WINDOW_HOURS = 24;

const HOUR_MS = 3_600_000;

/** The Cycle summaries the Cook Script kept (any session) and the time they are read at. */
export type CycleHistory = {
  readonly summaries: readonly CycleSummary[];
  readonly now: number;
};

/** Where the Creations per hour come from. */
export type CreationsSource = "cycle summaries" | "cooks";

/** Creations per hour by 1-based Tier. */
export type CreationsPerHour = ReadonlyMap<number, number>;

export type KnowledgeRate = {
  readonly source: CreationsSource;
  /** The Knowledge model, Knowledge EXP levels valued through the rate. */
  readonly knowledge: KnowledgeModel;
  /** Knowledge worth earned per hour (ln units per hour) at these upgrade levels. */
  readonly rate: (levels: readonly number[]) => number;
  /**
   * The rate with no Lithium Fire at these levels: a Creation in a Lithium
   * column earns `1 + fireEffectBase` times its EXP (the Fire rule's
   * `knowledgeRate`, ADR 0022).
   */
  readonly plain: (levels: readonly number[]) => number;
  /** `Bonus horizon x Δ Knowledge rate`, the upgrade optimizer's extra term. */
  readonly term: UpgradeTerm;
};

/**
 * Creations per hour from the Cycle summaries that ended in the last
 * `windowHours`, or null when the summaries do not reach back that far (the Cook Script
 * has not run that long) and the rate falls back to Cooks.
 */
export const creationsFromSummaries = (
  history: CycleHistory,
  windowHours: number = KNOWLEDGE_RATE_WINDOW_HOURS
): CreationsPerHour | null => {
  const since = history.now - windowHours * HOUR_MS;
  const { summaries } = history;
  if (
    summaries.length === 0 ||
    Math.min(...summaries.map((s) => s.start)) > since
  ) {
    return null;
  }
  const perHour = new Map<number, number>();
  for (const s of summaries) {
    if (s.end <= since || s.end > history.now) {
      continue;
    }
    for (const c of s.creations) {
      perHour.set(c.tier, (perHour.get(c.tier) ?? 0) + c.count / windowHours);
    }
  }
  return perHour;
};

/**
 * Creations per hour with no Cycle summaries: Cooks per hour at the Cook
 * tier (fuel generation over the Cook cost, at most what the cap holds a
 * held Cycle, #262), and one Merge per Cook at the Tier above.
 */
export const creationsFromCooks = (
  station: SushiStationData,
  levels: readonly number[] = station.upgradeLevels
): CreationsPerHour => {
  const model = stationModelFromSave({
    ...station,
    upgradeLevels: [...levels],
  });
  const board = saveBoard(station);
  // With the Wind, the Cook tier the Cook Script cooks and the Cooks the cap lets it
  // make an hour (ADR 0015, #262).
  const pick = autoCookTier(model, board);
  const cookTier = pick.tier;
  const cooks = cooksPerHourOf(model, board, pick);
  return new Map([
    [cookTier, cooks],
    [cookTier + 1, cooks],
  ]);
};

/**
 * Whether Slots are the Bottleneck: the last Cycle summary's Bottleneck when
 * one has it, else the Save's (fuel covers the Cook, no Slot empty). Never
 * under the Fill hold with no Cook rate budget (ADR 0052): the next Burst
 * frees the Slots and the fill after it waits on fuel. A summary says so by
 * its hold; the Save alone knows no Priority, so the Wind is taken for it.
 */
export const slotsAreTheBottleneck = (
  station: SushiStationData,
  history: CycleHistory | undefined
): boolean => {
  const model = stationModelFromSave(station);
  const windNoBudget =
    model.windOwned === true && (model.cookRateBudget ?? null) === null;
  const last = history?.summaries.reduce<CycleSummary | null>(
    (a, s) => (s.bottleneck !== null && (a === null || s.end > a.end) ? s : a),
    null
  );
  if (last != null) {
    return (
      last.bottleneck === "slots" &&
      !(windNoBudget && last.hold?.kind === "fill")
    );
  }
  if (windNoBudget) {
    return false;
  }
  const board = saveBoard(station);
  return (
    bottleneck({
      fuel: station.fuelCurrent,
      cost: fuelCost(autoCookTier(model, board).tier),
      gen: fuelGen(model, board),
      cap: model.fuelCap,
      emptySlots: emptySlots(board),
    }).kind === "slots"
  );
};

/**
 * The share of Creations in Lithium (pink) columns once Lithium Firelighter
 * and Seared Knowledge are owned: the off-green lit columns' share of the
 * Slots while Slots are the Bottleneck, 0 otherwise (those columns are
 * orange, ADR 0013).
 */
const lithiumShareOf = (
  station: SushiStationData,
  history: CycleHistory | undefined
): number => {
  if (!slotsAreTheBottleneck(station, history)) {
    return 0;
  }
  const model = stationModelFromSave(station);
  const board = saveBoard(station);
  const green = new Set(greenColumns(board, model).columns);
  let slots = 0;
  let pink = 0;
  board.positions.forEach((p, at) => {
    if (p.kind !== "slot") {
      return;
    }
    slots++;
    const column = at % COLUMNS;
    if (
      (board.fires[column] ?? FIRE.none) !== FIRE.none &&
      !green.has(column)
    ) {
      pink++;
    }
  });
  return slots > 0 ? pink / slots : 0;
};

/** The Board as the Save holds it. */
export const saveBoard = (station: SushiStationData): Board => {
  const sushi = (
    Array.isArray(station.rawSushiData) ? station.rawSushiData : []
  ) as readonly (readonly unknown[] | undefined)[];
  const numbers = (i: number): number[] =>
    (sushi[i] ?? []).map((v) => (v === null ? -1 : Number(v)));
  return boardFromSave({
    tiers: numbers(0),
    plates: numbers(1),
    fires: numbers(3),
  });
};

/**
 * The Knowledge rate of the Save (ADR 0013): Creations per hour from the
 * Cycle summaries or Cooks, EXP per Creation at the upgrade levels (with the
 * Lithium share), times each Tier's Knowledge worth.
 */
export const knowledgeRateFromSave = (
  station: SushiStationData,
  history?: CycleHistory,
  horizonHours: number = BONUS_HORIZON_HOURS
): KnowledgeRate => {
  const fromSummaries =
    history === undefined ? null : creationsFromSummaries(history);
  const creations = (levels: readonly number[]): CreationsPerHour =>
    fromSummaries ?? creationsFromCooks(station, levels);
  const share = lithiumShareOf(station, history);
  const doubled = station.doubledUpgrades;

  const rateWith = (
    levels: readonly number[],
    totals: readonly number[],
    worth: (tier: number) => number,
    lithiumShare: number = share
  ): number => {
    const fireBase = fireEffectBaseOf([...totals], station.sparks);
    const s =
      upgradeOwned(levels, SUSHI_UPGRADE.searedKnowledge) &&
      upgradeOwned(levels, SUSHI_UPGRADE.lithiumFirelighter)
        ? lithiumShare
        : 0;
    const exp =
      (1 - s) *
        knowledgeExpPerCreation(levels, doubled, totals, false, fireBase) +
      s * knowledgeExpPerCreation(levels, doubled, totals, true, fireBase);
    if (exp === 0) {
      return 0;
    }
    let rate = 0;
    for (const [tier, perHour] of creations(levels)) {
      rate += perHour * exp * worth(tier);
    }
    return rate;
  };

  // Knowledge EXP levels are worth `horizon x Δ rate` at the other Tiers' worth.
  const base = knowledgeModelFromSave(station);
  const knowledge = knowledgeModelFromSave(station, {
    rate: (totals) => rateWith(station.upgradeLevels, totals, base.worth),
    horizonHours,
  });
  const rate = (levels: readonly number[]): number =>
    rateWith(levels, knowledge.totals, knowledge.worth);
  return {
    source: fromSummaries === null ? "cooks" : "cycle summaries",
    knowledge,
    rate,
    plain: (levels) => rateWith(levels, knowledge.totals, knowledge.worth, 0),
    term: {
      label: "Knowledge",
      gain: (before, after) => horizonHours * (rate(after) - rate(before)),
    },
  };
};

/**
 * The model the Fire rule takes (ADR 0022): the Save's, with the Knowledge
 * rate it weighs a Lithium (pink) column against a purple one by. That rate
 * is read only when both can be set and Lithium is worth Knowledge
 * (Potassium and Lithium Firelighter, Seared Knowledge).
 */
export const fireModelFromSave = (
  station: SushiStationData,
  history?: CycleHistory,
  knowledgeRate?: KnowledgeRate
): StationModel => {
  const model = stationModelFromSave(station);
  const levels = station.upgradeLevels;
  if (
    !upgradeOwned(levels, SUSHI_UPGRADE.potassiumFirelighter) ||
    !upgradeOwned(levels, SUSHI_UPGRADE.lithiumFirelighter) ||
    !upgradeOwned(levels, SUSHI_UPGRADE.searedKnowledge)
  ) {
    return model;
  }
  const rate = knowledgeRate ?? knowledgeRateFromSave(station, history);
  return { ...model, knowledgeRate: rate.plain(levels) };
};
