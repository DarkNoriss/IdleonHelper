/**
 * The Doubler ranking (ADR 0053, #383): the order in which the next Doublers
 * add the most for good on this Save, each scored with the ones before it
 * placed. Advice for the player; the Cook Script places none and the shop's own score
 * does not read it. Pure, and up to about 50 ms: the view asks its worker
 * (ADR 0014).
 *
 * @see docs/adr/0053-doublers-are-ranked-by-what-they-add-for-good.md
 * @see docs/game-data/sushi-station.md, "Doublers"
 */
import {
  computeUniqueSushi,
  knowledgeBonusTotals,
  knowledgeExpPerCreation,
  knowledgeXpReq,
  KNOWLEDGE_TIERS,
  SUSHI_UPG,
  SUSHI_UPGRADE,
  upgCost,
  upgLvReq,
  upgradeOwned,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import type { SushiStationData } from "@/types/sushi-station";
import { heldCycleOf, heldCycleSeconds } from "./fuel-bank";
import { knowledgeBank, knowledgeGain, levelsTaken } from "./knowledge";
import {
  type CreationsSource,
  creationsFromCooks,
  creationsFromSummaries,
  type CycleHistory,
  KNOWLEDGE_RATE_WINDOW_HOURS,
  saveBoard,
} from "./knowledge-rate";
import {
  cookProgressPerHour,
  cookTierOnBar,
  cookTierPick,
  fuelCost,
  lnRatio,
  stationModelFromSave,
  windPaceOf,
} from "./optimizer";
import { sushiProgress } from "./planner";
import { salt } from "./rules";
import {
  BOTTOMLESS_SHAKERS,
  FREE_USE_CAP,
  WHOLESALE_PRICING,
} from "./upgrade-terms";
import {
  type GainPart,
  positionOf,
  researchGateFromSave,
  SASAPHRAX_SAFFRON,
  shopMetrics,
  upgradeName,
} from "./upgrades";

/** The upgrade ids that take a Doubler (the game's `Research[60]`). */
export const DOUBLER_UPGRADES: readonly number[] = [
  1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 20, 21, 22, 30, 31, 32, 33, 34, 35, 36, 37,
  38, 40, 41, 43,
];

const FUEL_CAPACITY: ReadonlySet<number> = new Set([1, 2, 3, 4, 5]);
const FASTBURN_FUEL: ReadonlySet<number> = new Set([8, 9, 10, 11, 12]);
/** The game reads its quantity only to draw the row's text (#377). */
const QUICKPAY_FEE = 35;

/** The places the Advisor shows, unless more Doublers are available. */
export const DOUBLER_PLACES = 5;

/** A gain under 1 % (ln units) is no placement to advise. */
export const MIN_DOUBLER_GAIN = 0.01;

/** Knowledge is what its levels multiply after this many days. */
export const DOUBLER_KNOWLEDGE_DAYS = 7;
/** Knowledge levels are taken this often a day: they raise the EXP of the next ones. */
const KNOWLEDGE_STEPS_A_DAY = 4;

/** A row is scored at the level where the next one costs more than this. */
const LEVEL_BUCKS_HOURS = 0.25;

/** From this quantity a doubled Sasaphrax Saffron would pay `round(Q/60)` = 1 hour a tier-up. */
const SAFFRON_TIER_UP_QUANTITY = 30;

export type DoublerCounts = {
  readonly owned: number;
  readonly placed: number;
  /** Owned and not placed, never under 0. */
  readonly available: number;
};

/** The Doublers of the Save. Cheap: a render may ask it. */
export const doublerCounts = (
  station: Pick<SushiStationData, "doublersOwned" | "doubledUpgrades">
): DoublerCounts => {
  const owned = station.doublersOwned;
  const placed = station.doubledUpgrades.length;
  return { owned, placed, available: Math.max(0, owned - placed) };
};

export type DoublerRow = {
  readonly id: number;
  readonly name: string;
  /** 1-based; null for a row Research still locks, which takes no place. */
  readonly place: number | null;
  /** The Research level a locked row needs. */
  readonly research?: number;
  readonly level: number;
  /** The level it was scored at: its own, or the one minutes of bucks reach. */
  readonly scoredAt: number;
  /** The Doubler's gain in ln units, and its non-zero parts. */
  readonly gain: number;
  readonly parts: readonly GainPart[];
  /** The gain in the player's terms. */
  readonly reason: string;
  /** What only the game's code says, shown beside the row and not counted. */
  readonly note?: string;
};

export type NoGainRow = {
  readonly id: number;
  readonly name: string;
  readonly reason: string;
};

export type DoublerRanking = {
  /** The places in order, each locked row before the first place it would beat. */
  readonly rows: readonly DoublerRow[];
  /** The rows not worth a Doubler once those places are taken. */
  readonly noGain: readonly NoGainRow[];
  /** Where the Knowledge part's Creations come from. */
  readonly creations: CreationsSource;
};

export type DoublerInput = {
  readonly station: SushiStationData;
  readonly cycles?: CycleHistory;
  /** Places to rank; unset: 5, or as many as are available if that is more. */
  readonly places?: number;
};

/** What the station makes at some levels and Doublers: all a Doubler can move. */
type Worth = {
  readonly bucksPerHour: number;
  /** Hours of bucks a Saffron use pays; 0 with no Saffron Shaker. */
  readonly saffronHours: number;
  /** The free-use chance of a Shaker, 0 to `FREE_USE_CAP`. */
  readonly freeUse: number;
  /** What Wholesale Pricing divides every cost by. */
  readonly priceDivisor: number;
  /** Progress an hour, up to a factor that is the same on both sides. */
  readonly progress: number;
  /** A day's Progress with Salt's lifts, against the same day without. */
  readonly saltFactor: number;
  readonly expPerCreation: number;
};

const FULL_DAY = 24;

/** Bucks of a day with its Saffron uses, against the same day without. */
const saffronFactor = (w: Worth): number =>
  1 + w.saffronHours / (1 - w.freeUse) / FULL_DAY;

/**
 * Progress an hour as the Cook Script really made it (ADR 0038): what the Cycle
 * summaries of the last day gained, over that day.
 */
const realizedProgress = (history: CycleHistory): number => {
  const since = history.now - KNOWLEDGE_RATE_WINDOW_HOURS * 3_600_000;
  return (
    history.summaries
      .filter((s) => s.end > since && s.end <= history.now)
      .reduce((sum, s) => sum + s.progressAfter - s.progressBefore, 0) /
    KNOWLEDGE_RATE_WINDOW_HOURS
  );
};

const withDoubler = (
  station: SushiStationData,
  id: number
): SushiStationData => ({
  ...station,
  doubledUpgrades: [...station.doubledUpgrades, id],
});

/** The score's functions for one Save: everything a Doubler does not move is read once. */
const scorerOf = (saved: SushiStationData, history?: CycleHistory) => {
  const raw = saved.rawSushiData as number[][];
  const totals = knowledgeBonusTotals(raw);
  const unique = computeUniqueSushi(raw);
  const board = saveBoard(saved);
  const onBar = cookTierOnBar(Number(raw[4]?.[4] ?? 0));
  const held = heldCycleOf(history);

  const summaries =
    history === undefined ? null : creationsFromSummaries(history);
  const creations = summaries ?? creationsFromCooks(saved);

  // The Fill hold's pace, and the Cook tier a Doubler is not taken to move.
  const model = stationModelFromSave(saved);
  const pace = windPaceOf(model, board, onBar);
  const fillCost =
    pace !== null && pace.fuelGen > 0
      ? fuelCost(cookTierPick(model, pace, onBar).tier)
      : null;

  const saltProgress = salt(board, unique).lifts.reduce(
    (sum, l) => sum + l.chance * (sushiProgress(l.to) - sushiProgress(l.from)),
    0
  );
  const progressNow =
    history !== undefined && summaries !== null
      ? realizedProgress(history)
      : pace === null
        ? cookProgressPerHour(model, board)
        : 0;

  /** The fill's fuel an hour at a station's Upgrades and Doublers. */
  const fillGen = (station: SushiStationData): number =>
    windPaceOf(stationModelFromSave(station), board, onBar)?.fuelGen ?? 0;

  /** A held Cycle's seconds with the fuel cap taken as bought. */
  const cycleSeconds = (station: SushiStationData): number =>
    heldCycleSeconds(held, {
      cost: fillCost ?? 0,
      cap: Number.POSITIVE_INFINITY,
      genPerSecond: fillGen(station) / 3600,
    });

  const worth = (station: SushiStationData): Worth => {
    const levels = station.upgradeLevels;
    const doubled = station.doubledUpgrades;
    const freeUse = Math.min(
      FREE_USE_CAP,
      (upgradeQTY(BOTTOMLESS_SHAKERS, levels, doubled) + (totals[5] ?? 0)) / 100
    );
    return {
      bucksPerHour: shopMetrics(station).bucksPerHour(levels),
      saffronHours: upgradeOwned(levels, SUSHI_UPGRADE.saffron)
        ? Math.round(1 + upgradeQTY(SASAPHRAX_SAFFRON, levels, doubled))
        : 0,
      freeUse,
      priceDivisor: 1 + upgradeQTY(WHOLESALE_PRICING, levels, doubled) / 100,
      progress:
        pace === null
          ? cookProgressPerHour(stationModelFromSave(station), board)
          : fillCost === null
            ? 0
            : 1 / cycleSeconds(station),
      saltFactor:
        upgradeOwned(levels, SUSHI_UPGRADE.salt) && progressNow > 0
          ? 1 + saltProgress / (1 - freeUse) / progressNow / FULL_DAY
          : 1,
      expPerCreation: knowledgeExpPerCreation(
        levels,
        doubled,
        totals,
        false,
        0
      ),
    };
  };

  const bank = knowledgeBank(saved);
  const weeks = new Map<number, number[][]>();
  /**
   * The Save's `Sushi` after 7 days at today's Creations, with the EXP a
   * Creation gives now: each level taken at its price, the EXP left over
   * counted as a part of the next.
   */
  const afterDays = (expPerCreation: number): number[][] => {
    const known = weeks.get(expPerCreation);
    if (known !== undefined) {
      return known;
    }
    const steps = DOUBLER_KNOWLEDGE_DAYS * KNOWLEDGE_STEPS_A_DAY;
    const stepHours = FULL_DAY / KNOWLEDGE_STEPS_A_DAY;
    const knowing = (levels: readonly number[]): number[][] => {
      const sushi = [...raw];
      sushi[7] = [...levels];
      return sushi;
    };
    let now = bank;
    for (let i = 0; i < steps; i++) {
      // Knowledge EXP (category 1) grows with the levels taken on the way.
      const exp =
        (expPerCreation *
          (1 + (knowledgeBonusTotals(knowing(now.levels))[1] ?? 0) / 100)) /
        (1 + (totals[1] ?? 0) / 100);
      now = levelsTaken(
        now,
        Array.from(
          { length: KNOWLEDGE_TIERS },
          (_, t) => (creations.get(t + 1) ?? 0) * exp * stepHours
        )
      );
    }
    const sushi = knowing(
      now.levels.map((lv, t) => lv + (now.exp[t] ?? 0) / knowledgeXpReq(lv))
    );
    weeks.set(expPerCreation, sushi);
    return sushi;
  };

  const partsOf = (after: Worth, before: Worth): GainPart[] =>
    [
      {
        label: "bucks/h",
        gain: lnRatio(after.bucksPerHour, before.bucksPerHour),
      },
      {
        label: "Saffron",
        gain: lnRatio(saffronFactor(after), saffronFactor(before)),
      },
      {
        label: "cheaper upgrades",
        gain: lnRatio(after.priceDivisor, before.priceDivisor),
      },
      { label: "Progress/h", gain: lnRatio(after.progress, before.progress) },
      { label: "Salt", gain: lnRatio(after.saltFactor, before.saltFactor) },
      {
        label: "Knowledge",
        gain:
          after.expPerCreation === before.expPerCreation
            ? 0
            : knowledgeGain(
                afterDays(after.expPerCreation),
                afterDays(before.expPerCreation),
                saved
              ),
      },
    ].filter((p) => p.gain !== 0);

  const levelBucks =
    shopMetrics(saved).bucksPerHour(saved.upgradeLevels) * LEVEL_BUCKS_HOURS;
  /** The station with row `id` at the level it is scored at. */
  const raised = (station: SushiStationData, id: number): SushiStationData => {
    const levels = [...station.upgradeLevels];
    const max = SUSHI_UPG[id]?.[1] ?? 0;
    while (
      (levels[id] ?? 0) < max &&
      upgCost(
        positionOf(id),
        levels,
        station.doubledUpgrades,
        totals,
        unique
      ) <= levelBucks
    ) {
      levels[id] = (levels[id] ?? 0) + 1;
    }
    return { ...station, upgradeLevels: levels };
  };

  return {
    creations: (summaries === null
      ? "cooks"
      : "cycle summaries") as CreationsSource,
    /** Whether a held Cycle still waits on fuel, with the cap taken as bought. */
    fillWaits: (station: SushiStationData): boolean =>
      fillCost !== null && cycleSeconds(station) > held.otherSeconds,
    wind: pace !== null,
    score: (station: SushiStationData, id: number): Scored => {
      const without = raised(station, id);
      const before = worth(without);
      const after = worth(withDoubler(without, id));
      const parts = partsOf(after, before);
      return {
        id,
        scoredAt: without.upgradeLevels[id] ?? 0,
        before,
        after,
        parts,
        gain: parts.reduce((sum, p) => sum + p.gain, 0),
      };
    },
  };
};

type Scored = {
  readonly id: number;
  readonly scoredAt: number;
  readonly before: Worth;
  readonly after: Worth;
  readonly parts: readonly GainPart[];
  readonly gain: number;
};

/** "53%" of a gain in ln units or of a ratio's logarithm. */
const percentMore = (gain: number): string => {
  const pct = Math.expm1(gain) * 100;
  return `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`;
};
const chance = (share: number): string => `${(share * 100).toFixed(1)}%`;

const partOf = (s: Scored, label: string): number =>
  s.parts.find((p) => p.label === label)?.gain ?? 0;

/** A ranked row's gain in the player's terms. */
const reasonOf = (s: Scored, wind: boolean): string => {
  const { before, after } = s;
  switch (s.id) {
    case WHOLESALE_PRICING: {
      const cheaper = after.priceDivisor / before.priceDivisor;
      return `Upgrades cost ${Math.round((1 - 1 / cheaper) * 100)}% less: the same bucks buy ${cheaper.toFixed(2)}x as much (bucks/h itself does not change)`;
    }
    case BOTTOMLESS_SHAKERS:
      return `free Shaker use ${chance(before.freeUse)} to ${chance(after.freeUse)} (${FREE_USE_CAP * 100}% is the most)`;
    case SASAPHRAX_SAFFRON:
      return `a Saffron use pays ${after.saffronHours} h of bucks, not ${before.saffronHours} h`;
    case SUSHI_UPGRADE.secondDegreeSearing:
    case SUSHI_UPGRADE.thirdDegreeSearing:
      return `${(after.expPerCreation / before.expPerCreation).toFixed(2)}x Knowledge EXP a Creation: after ${DOUBLER_KNOWLEDGE_DAYS} days its extra levels are worth ${percentMore(partOf(s, "Knowledge"))}`;
    default:
      break;
  }
  if (FASTBURN_FUEL.has(s.id) || FUEL_CAPACITY.has(s.id)) {
    const progress = percentMore(partOf(s, "Progress/h"));
    return wind
      ? `+${progress} Cycles an hour: the fill waits less on fuel`
      : `+${progress} Progress/h from Cooks`;
  }
  return `+${percentMore(partOf(s, "bucks/h"))} bucks/h`;
};

/** Why a row is not worth a Doubler. */
const noGainReason = (
  s: Scored,
  station: SushiStationData,
  scorer: ReturnType<typeof scorerOf>
): string => {
  if (s.id === QUICKPAY_FEE) {
    return "the game never reads its quantity";
  }
  if (FUEL_CAPACITY.has(s.id)) {
    return scorer.wind
      ? "the shop buys the cap for seconds of bucks"
      : "a bigger cap cooks no higher Tier";
  }
  if (s.scoredAt === 0) {
    return "still at Lv 0, and one level costs over 15 minutes of bucks";
  }
  if (FASTBURN_FUEL.has(s.id)) {
    return scorer.wind && !scorer.fillWaits(station)
      ? "the fill no longer waits on fuel"
      : "too small a part of the fuel generation";
  }
  switch (s.id) {
    case SUSHI_UPGRADE.shakeNBake:
      return "its fuel is not counted: it comes only with a Shaker use";
    case SASAPHRAX_SAFFRON:
      return s.after.saffronHours === 0
        ? "the Saffron Shaker is not owned"
        : "under 1%";
    case BOTTOMLESS_SHAKERS:
      return s.before.freeUse >= FREE_USE_CAP
        ? `free Shaker use is at its ${FREE_USE_CAP * 100}% already`
        : "a free Shaker use adds too little yet";
    case SUSHI_UPGRADE.secondDegreeSearing:
    case SUSHI_UPGRADE.thirdDegreeSearing:
      return s.after.expPerCreation === 0
        ? "Seared Knowledge is not owned"
        : "today's Creations earn too few Knowledge levels";
    default:
      return "under 1%";
  }
};

/** The Research level row `id` needs. */
const researchNeeded = (id: number): number => upgLvReq(positionOf(id));

const byGain = (a: Scored, b: Scored): number => b.gain - a.gain;

/**
 * The Doubler ranking of ADR 0053. Greedy: the best open row takes the
 * place, the rest are scored again with it doubled. A row Research locks is
 * scored along and shown before the first place it would beat.
 */
export const rankDoublers = ({
  station,
  cycles,
  places = Math.max(DOUBLER_PLACES, doublerCounts(station).available),
}: DoublerInput): DoublerRanking => {
  // A placement outlives the settings: the limited mode does not count.
  const saved: SushiStationData = { ...station, cookRateBudget: null };
  const scorer = scorerOf(saved, cycles);
  const gate = researchGateFromSave(saved).level;
  const isLocked = (id: number): boolean => researchNeeded(id) > gate;

  let now = saved;
  let left = DOUBLER_UPGRADES.filter(
    (id) => !saved.doubledUpgrades.includes(id)
  );
  const rows: DoublerRow[] = [];
  const add = (s: Scored, place: number | null): void => {
    left = left.filter((id) => id !== s.id);
    rows.push({
      id: s.id,
      name: upgradeName(s.id),
      place,
      ...(place === null ? { research: researchNeeded(s.id) } : {}),
      level: saved.upgradeLevels[s.id] ?? 0,
      scoredAt: s.scoredAt,
      gain: s.gain,
      parts: s.parts,
      reason: reasonOf(s, scorer.wind),
      ...(s.id === SASAPHRAX_SAFFRON &&
      2 * s.scoredAt >= SAFFRON_TIER_UP_QUANTITY
        ? {
            note: "may also pay an hour of each new sushi's bucks: read from the game's code, never seen live, not counted here",
          }
        : {}),
    });
  };

  let scored: Scored[] = [];
  for (let place = 1; ; place++) {
    scored = left.map((id) => scorer.score(now, id)).sort(byGain);
    const worthIt = scored.filter((s) => s.gain >= MIN_DOUBLER_GAIN);
    const best = worthIt.find((s) => !isLocked(s.id));
    if (place > places) {
      break;
    }
    for (const s of worthIt) {
      if (s === best) {
        break;
      }
      add(s, null);
    }
    if (best === undefined) {
      break;
    }
    add(best, place);
    now = withDoubler(now, best.id);
  }

  return {
    rows,
    noGain: scored
      .filter((s) => s.gain < MIN_DOUBLER_GAIN)
      .sort((a, b) => a.id - b.id)
      .map((s) => ({
        id: s.id,
        name: upgradeName(s.id),
        reason: noGainReason(s, now, scorer),
      })),
    creations: scorer.creations,
  };
};
