/**
 * The upgrade optimizer's terms beyond bucks and Progress per hour (#256):
 * rows the score `(Δln bucksPerHr + Δln ProgressPerHr) / cost` would leave
 * at nothing, valued in the same ln units from the game's formulas.
 *
 * - **Slots**: Sushi, Hot, Cold and Milktoast Slot each add a Slot. A Slot
 *   adds Progress only while Slots are the Bottleneck, as `ln(N+1 / N)`.
 * - **Plates**: a Slot with a Plate effect is worth what the Plate adds on
 *   top. The new Slot takes the first locked position (owned Slots are one
 *   row-major block, #218) and, while Slots are the Bottleneck, a Cook-tier
 *   sushi. A Hot Plate goes on the best Fire (#218 keeps Hot Plates in the
 *   green columns, a plain Slot moving out) and adds the Parked layout's
 *   bucks. A Cold or Milktoast Plate adds its daily Knowledge EXP on the
 *   sushi the Parked layout gives it, at each Tier's Knowledge worth (ADR
 *   0013), counted over the Bonus horizon.
 * - **Cheaper upgrades**: Wholesale Pricing divides every cost by
 *   `1 + Q36/100`, so the same bucks buy that much more: `Δln (1 + Q36/100)`,
 *   the weight Knowledge category 6 already gets.
 * - **Shakers** (#222, #242): each owned Shaker gets `1 / (1 - free chance)`
 *   uses a day (the daily one; Grid bonus 188 is not read, so this is a floor).
 *   A Saffron use pays `round(1 + Q22)` hours of bucks; with Shake N' Bake
 *   every use adds `1 + 9 * Q20/100` hours of fuel, worth Progress unless
 *   Slots are the Bottleneck; a Salt use adds the Progress of its expected
 *   lifts on the Save's Board. A Perfecto (Pepper's roll) is worth nothing
 *   (spec #227), so Salt, Saffron, Shake N' Bake, Bottomless Shakers and
 *   Sasaphrax Saffron get a gain, and Pepper only through Shake N' Bake.
 * - **Sparks** (ADR 0022): a purple Fire adds a Spark a second, and Sparks
 *   raise every Fire's effect for good. A pick that changes how many purple
 *   Fires the Fire rule sets on the Save's Board (Potassium Firelighter) is
 *   worth Δln bucks/hr + Δln Progress/hr + Bonus horizon x Δ Knowledge rate
 *   at the Save's Sparks plus a Bonus horizon of each purple Fire's.
 * - **Fuel cap** (ADR 0052, fuel-bank.ts): the fill time a bigger cap saves
 *   a held Cycle, until the Fuel bank pays for the whole fill.
 *
 * @see docs/game-data/sushi-station.md
 */
import {
  currencyPerTier,
  dailyPlateExp,
  computeUniqueSushi,
  KNOWLEDGE_TIERS,
  SUSHI_UPGRADE,
  upgradeOwned,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import type { SushiStationData } from "@/types/sushi-station";
import { type Board, COLUMNS, type Position, TOP_TIER } from "./board";
import { fuelCapTerm } from "./fuel-bank";
import type { KnowledgeModel } from "./knowledge";
import {
  type CycleHistory,
  fireModelFromSave,
  type KnowledgeRate,
  knowledgeRateFromSave,
  saveBoard,
  slotsAreTheBottleneck,
} from "./knowledge-rate";
import {
  autoCookTier,
  BONUS_HORIZON_HOURS,
  type Bottleneck,
  cookProgressPerHour,
  FIRE,
  fireRule,
  fuelGen,
  lnRatio,
  PLATE,
  parkedLayout,
  type StationModel,
  slotMultiplier,
  sparksOverHorizon,
  stationModelFromSave,
} from "./optimizer";
import { sushiProgress } from "./planner";
import { salt } from "./rules";
import { shakerFuel, shakersOwned } from "./shakers";
import {
  type ShopMetrics,
  shopMetrics,
  type UpgradeTerm,
  withSparks,
} from "./upgrades";

/** The upgrade ids that add a Slot, by the Plate it comes with. */
export const SLOT_UPGRADE = {
  sushiSlot: 0,
  hotSlot: 14,
  coldSlot: 15,
  milktoastSlot: 16,
} as const;

const SLOT_IDS: readonly number[] = Object.values(SLOT_UPGRADE);

/** Owned Slots at some upgrade levels: `min(120, 10 + L0 + L14 + L15 + L16)`. */
export const ownedSlots = (levels: readonly number[]): number =>
  Math.min(
    120,
    10 + SLOT_IDS.reduce((sum, id) => sum + (Number(levels[id]) || 0), 0)
  );

/** Slots: one more Slot adds `ln(N+1 / N)` Progress while Slots are the Bottleneck. */
const slotsTerm = (bottleneck: boolean): UpgradeTerm => ({
  label: "Slots",
  gain: (before, after) =>
    bottleneck ? lnRatio(ownedSlots(after), ownedSlots(before)) : 0,
});

/** The upgrade that added a Slot between two level sets, or null. */
const slotBought = (
  before: readonly number[],
  after: readonly number[]
): number | null =>
  SLOT_IDS.find((id) => (Number(after[id]) || 0) > (Number(before[id]) || 0)) ??
  null;

const PLATE_OF: Readonly<Record<number, number>> = {
  [SLOT_UPGRADE.sushiSlot]: PLATE.regular,
  [SLOT_UPGRADE.hotSlot]: PLATE.hot,
  [SLOT_UPGRADE.coldSlot]: PLATE.cold,
  [SLOT_UPGRADE.milktoastSlot]: PLATE.milktoast,
};

const fireAt = (board: Board, at: number): number =>
  board.fires[at % COLUMNS] ?? FIRE.none;

/**
 * The Board with one more Slot of `plate` at the first locked position,
 * holding `sushi`. A Hot Plate goes where the best non-Hot Slot is (its
 * Plate moves to the new Slot). Null when no position is locked.
 */
const withSlot = (
  board: Board,
  plate: number,
  sushi: number | null,
  model: StationModel
): { board: Board; at: number } | null => {
  const at = board.positions.findIndex((p) => p.kind === "locked");
  if (at < 0) {
    return null;
  }
  const positions: Position[] = [...board.positions];
  if (plate === PLATE.hot) {
    let best = -1;
    let bestM = 0;
    board.positions.forEach((p, i) => {
      if (p.kind !== "slot" || p.plate === PLATE.hot) {
        return;
      }
      const m = slotMultiplier(PLATE.hot, fireAt(board, i), model);
      if (m > bestM) {
        best = i;
        bestM = m;
      }
    });
    if (
      best >= 0 &&
      bestM > slotMultiplier(PLATE.hot, fireAt(board, at), model)
    ) {
      const moved = positions[best] as Position & { kind: "slot" };
      positions[best] = { ...moved, plate: PLATE.hot };
      positions[at] = { kind: "slot", plate: moved.plate, sushi };
      return { board: { fires: board.fires, positions }, at: best };
    }
  }
  positions[at] = { kind: "slot", plate, sushi };
  return { board: { fires: board.fires, positions }, at };
};

/** Bucks per hour of a Board before the currency multi: `perTier(t) x Plate x Fire`. */
const boardBucks = (board: Board, model: StationModel): number =>
  board.positions.reduce(
    (sum, p, at) =>
      p.kind === "slot" && typeof p.sushi === "number"
        ? sum +
          currencyPerTier(p.sushi - 1) *
            slotMultiplier(p.plate, fireAt(board, at), model)
        : sum,
    0
  );

/**
 * Knowledge worth per day of a Cold or Milktoast Plate at `at` on a parked
 * Board: its daily EXP (`dailyPlateExp`) times each Tier's worth.
 */
const plateKnowledgePerDay = (
  station: SushiStationData,
  board: Board,
  at: number,
  knowledge: KnowledgeModel
): number => {
  const p = board.positions[at];
  if (p?.kind !== "slot" || typeof p.sushi !== "number") {
    return 0;
  }
  const tiers: number[] = [];
  const plates: number[] = [];
  tiers[at] = p.sushi - 1;
  plates[at] = p.plate;
  const exp = dailyPlateExp(
    { 0: tiers, 1: plates, 3: board.fires },
    station.upgradeLevels,
    station.doubledUpgrades,
    knowledge.totals,
    knowledge.fireEffectBase
  );
  let worth = 0;
  for (let t = 0; t < KNOWLEDGE_TIERS; t++) {
    worth += (exp[t] ?? 0) * knowledge.worth(t + 1);
  }
  return worth;
};

/**
 * Plates: what a Slot's Plate adds over a plain Slot in the same place, by
 * the upgrade that adds it. A plain Slot's is 0.
 */
const platesTerm = (
  station: SushiStationData,
  bottleneck: boolean,
  knowledge: KnowledgeModel,
  horizonHours: number = BONUS_HORIZON_HOURS
): UpgradeTerm => {
  const model = stationModelFromSave(station);
  const board = saveBoard(station);
  // A new Slot holds what Auto cooks: with the Wind, `c* - k` (ADR 0015).
  const sushi = bottleneck ? autoCookTier(model, board).tier : null;
  const plain = withSlot(board, PLATE.regular, sushi, model);
  const value = new Map<number, number>();
  for (const id of SLOT_IDS) {
    const plate = PLATE_OF[id]!;
    const added = withSlot(board, plate, sushi, model);
    if (plate === PLATE.regular || plain === null || added === null) {
      value.set(id, 0);
      continue;
    }
    const parked = parkedLayout(added.board, model).board;
    if (plate === PLATE.hot) {
      value.set(
        id,
        lnRatio(
          boardBucks(parked, model),
          boardBucks(parkedLayout(plain.board, model).board, model)
        )
      );
      continue;
    }
    // EXP comes once a day; over the Bonus horizon that is horizon/24 days.
    value.set(
      id,
      (horizonHours / 24) *
        plateKnowledgePerDay(station, parked, added.at, knowledge)
    );
  }
  return {
    label: "Plates",
    gain: (before, after) => {
      const id = slotBought(before, after);
      return id === null ? 0 : (value.get(id) ?? 0);
    },
  };
};

/** Wholesale Pricing's upgrade id. */
export const WHOLESALE_PRICING = 36;

/** Cheaper upgrades: Wholesale Pricing's `Δln (1 + Q36/100)`. */
const cheaperUpgradesTerm = (doubled: readonly number[]): UpgradeTerm => ({
  label: "cheaper upgrades",
  gain: (before, after) =>
    lnRatio(
      1 + upgradeQTY(WHOLESALE_PRICING, after, doubled) / 100,
      1 + upgradeQTY(WHOLESALE_PRICING, before, doubled) / 100
    ),
});

/** Bottomless Shakers' and Sasaphrax Saffron's upgrade ids. */
export const BOTTOMLESS_SHAKERS = 21;
export const SASAPHRAX_SAFFRON = 22;
/** The free-use chance never passes this (#222). */
export const FREE_USE_CAP = 0.6;

/** Shakers: what a day of Shaker uses is worth at some upgrade levels. */
const shakersTerm = (
  station: SushiStationData,
  bottleneck: boolean,
  knowledge: KnowledgeModel
): UpgradeTerm => {
  const model = stationModelFromSave(station);
  const doubled = station.doubledUpgrades;
  const board = saveBoard(station);
  const pick = autoCookTier(model, board);
  // Progress of one Salt use: each lift's chance times the Progress it adds.
  const saltProgress = salt(
    board,
    computeUniqueSushi(station.rawSushiData)
  ).lifts.reduce(
    (sum, l) =>
      l.from < TOP_TIER
        ? sum + l.chance * (sushiProgress(l.to) - sushiProgress(l.from))
        : sum,
    0
  );
  // Progress an hour from the Cooks Auto really makes (#263).
  const progress = cookProgressPerHour(model, board);
  // An hour of Shake N' Bake fuel is worth an hour of Cooks only while the
  // fuel becomes Cooks: none while the cap sets the Cooks an hour (the cap
  // refills within a held Cycle, so the extra fuel goes over it), and never
  // more than the cap holds (#263).
  const gen = fuelGen(model, board);
  const capHours = gen > 0 ? model.fuelCap / gen : 0;
  const value = (levels: readonly number[]): number => {
    const owned = shakersOwned(levels);
    const free = Math.min(
      FREE_USE_CAP,
      (upgradeQTY(BOTTOMLESS_SHAKERS, levels, doubled) +
        (knowledge.totals[5] ?? 0)) /
        100
    );
    const perDay = 1 / (1 - free);
    const shakers = Object.values(owned).filter(Boolean).length;
    // Hours of fuel per use, as `shakerFuel` counts it with 1 fuel an hour.
    const fuelHours =
      bottleneck || pick.capBound === true
        ? 0
        : Math.min(
            capHours,
            shakerFuel({
              fuel: 0,
              cap: 0,
              gen: 1,
              shakeNBake: upgradeQTY(SUSHI_UPGRADE.shakeNBake, levels, doubled),
              overtuned: false,
            })
          );
    const bucksHours = owned.saffron
      ? perDay * Math.round(1 + upgradeQTY(SASAPHRAX_SAFFRON, levels, doubled))
      : 0;
    const progressHours =
      shakers * perDay * fuelHours +
      (owned.salt && progress > 0 ? (perDay * saltProgress) / progress : 0);
    return Math.log1p(bucksHours / 24) + Math.log1p(progressHours / 24);
  };
  return {
    label: "Shakers",
    gain: (before, after) => value(after) - value(before),
  };
};

/**
 * Sparks (ADR 0022): what the purple Fires a pick lets the Fire rule set
 * add over the Bonus horizon. `k` purple Fires make `k x 3600 x horizon`
 * Sparks; the gain is bucks, Progress and the Knowledge rate at those Sparks
 * against the Save's, in ln units, on the Save's Fires. 0 for a pick that
 * leaves `k` as it is. Not net of what a purple column's other Fire gave:
 * the Fire rule sets a purple Fire only where its Sparks beat that.
 */
export const sparksTerm = (
  station: SushiStationData,
  history?: CycleHistory,
  knowledgeRate: KnowledgeRate = knowledgeRateFromSave(station, history),
  horizonHours: number = BONUS_HORIZON_HOURS
): UpgradeTerm => {
  const board = saveBoard(station);
  const bottleneckNow: Bottleneck = slotsAreTheBottleneck(station, history)
    ? { kind: "slots", urgencyHours: 0 }
    : { kind: "fuel", etaHours: 0 };
  // The Fire rule is over a ms a run and most rows leave its model as it is,
  // so each model runs it once: a shop decision stays under 50 ms (ADR 0014).
  const purpleOf = new Map<string, number>();
  const purple = (levels: readonly number[]): number => {
    const model = fireModelFromSave(
      { ...station, upgradeLevels: [...levels] },
      history,
      knowledgeRate
    );
    const key = JSON.stringify(model);
    let k = purpleOf.get(key);
    if (k === undefined) {
      k = fireRule(board, model, bottleneckNow).fires.filter(
        (f) => f === FIRE.potassium
      ).length;
      purpleOf.set(key, k);
    }
    return k;
  };
  const sparks = station.sparks;
  const step = sparksOverHorizon(horizonHours);
  const earnings = new Map<
    number,
    { metrics: ShopMetrics; rate: KnowledgeRate }
  >();
  const at = (s: number) => {
    let e = earnings.get(s);
    if (e === undefined) {
      e = {
        metrics: shopMetrics(station, undefined, s),
        rate: knowledgeRateFromSave(withSparks(station, s), history),
      };
      earnings.set(s, e);
    }
    return e;
  };
  // What `k` purple Fires' Sparks add at some levels, in ln units.
  const added = (levels: readonly number[], k: number): number => {
    if (k === 0) {
      return 0;
    }
    const now = at(sparks);
    const then = at(sparks + k * step);
    return (
      lnRatio(
        then.metrics.bucksPerHour(levels),
        now.metrics.bucksPerHour(levels)
      ) +
      lnRatio(
        then.metrics.progressPerHour(levels),
        now.metrics.progressPerHour(levels)
      ) +
      horizonHours * (then.rate.rate(levels) - now.rate.rate(levels))
    );
  };
  return {
    label: "Sparks",
    gain: (before, after) => {
      if (
        !upgradeOwned(before, SUSHI_UPGRADE.potassiumFirelighter) &&
        !upgradeOwned(after, SUSHI_UPGRADE.potassiumFirelighter)
      ) {
        return 0;
      }
      const kBefore = purple(before);
      const kAfter = purple(after);
      return kBefore === kAfter
        ? 0
        : added(after, kAfter) - added(before, kBefore);
    },
  };
};

/**
 * Every term the optimizer adds to bucks and Progress per hour: the
 * Knowledge rate (#253), Slots, Plates, Shakers and cheaper upgrades (#256),
 * Sparks (ADR 0022), the fuel cap (ADR 0052).
 */
export const upgradeTerms = (
  station: SushiStationData,
  history?: CycleHistory,
  knowledgeRate: KnowledgeRate = knowledgeRateFromSave(station, history)
): UpgradeTerm[] => {
  const bottleneck = slotsAreTheBottleneck(station, history);
  return [
    knowledgeRate.term,
    slotsTerm(bottleneck),
    platesTerm(station, bottleneck, knowledgeRate.knowledge),
    cheaperUpgradesTerm(station.doubledUpgrades),
    shakersTerm(station, bottleneck, knowledgeRate.knowledge),
    sparksTerm(station, history, knowledgeRate),
    fuelCapTerm(station, history),
  ];
};
