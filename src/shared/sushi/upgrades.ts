/**
 * The Sushi Station upgrade optimizer (#217, #239): which shop row to buy
 * next. Greedy on `(Δln bucksPerHr + Δln ProgressPerHr + Bonus horizon x
 * Δ Knowledge rate + the Slot, Plate, Shaker and cheaper-upgrade terms) /
 * cost` (ADR 0013, #256), the Must-have upgrades first, gated as the game
 * gates the shop, never spending below a reserve of hours of bucks income. Pure; Auto, the `upgrade` mode and
 * the Advisor share it.
 *
 * The other parts come in as `extraTerms` (gains in the same ln units, each
 * with a label for the reason text): callers pass `upgradeTerms(...)`
 * (upgrade-terms.ts): the Knowledge rate (#253), Slots, Plates, Shakers and
 * cheaper upgrades (#256), Sparks (ADR 0022).
 *
 * @see docs/game-data/sushi-station.md
 */
import {
  computeUniqueSushi,
  knowledgeBonusTotals,
  SLOT_TO_UPG,
  SUSHI_UPG,
  SUSHI_UPGRADE,
  totalBucksPerHr,
  upgCost,
  upgLvReq,
  upgradeOwned,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import type { SushiStationData } from "@/types/sushi-station";
import { type Board, boardFromSave } from "./board";
import {
  cookProgressPerHour,
  lnRatio,
  stationModelFromSave,
} from "./optimizer";
import { comboMulti } from "./rules";

/** Shop rows (positions in shop order). */
export const SHOP_ROWS = SLOT_TO_UPG.length;

/** The Must-have upgrades by id, in shop order: Tier Vision, Combo Meter, Movement Mittens, Barium Firelighter, Heat of the East Wind. */
export const MUST_HAVE_IDS: readonly number[] = [
  SUSHI_UPGRADE.tierVision,
  SUSHI_UPGRADE.comboMeter,
  SUSHI_UPGRADE.movementMittens,
  SUSHI_UPGRADE.bariumFirelighter,
  SUSHI_UPGRADE.heatOfTheEastWind,
];

/** The shop position of upgrade `id`. */
export const positionOf = (id: number): number => SLOT_TO_UPG.indexOf(id);

/** The upgrade id at shop position `position`. */
export const idAt = (position: number): number => SLOT_TO_UPG[position] ?? -1;

export const upgradeName = (id: number): string =>
  SUSHI_UPG[id]?.[0] ?? `upgrade ${id}`;

const maxLevel = (id: number): number => SUSHI_UPG[id]?.[1] ?? 0;

/** The Research level the shop is gated by, and whose it is. */
export type ResearchGate = {
  readonly level: number;
  /**
   * The character (index) the level is from when the Save names no active
   * character: the one to switch to for the rows it unlocks. Absent when the
   * level was read on screen.
   */
  readonly character?: number;
};

/**
 * The Research gate from the Save. The Save names no active character (no
 * mapped key does, #239), so the gate is the highest level, with the
 * character who has it named so the player can switch to them.
 */
export const researchGateFromSave = (
  station: Pick<SushiStationData, "researchByCharacter">
): ResearchGate => {
  let character = -1;
  let level = 0;
  station.researchByCharacter.forEach((l, i) => {
    if (l > level) {
      level = l;
      character = i;
    }
  });
  return character < 0 ? { level: 0 } : { level, character };
};

/**
 * The Research gate the shop shows: its first "RESEARCH LV N REQUIRED"
 * banner sits on row `firstLocked` (`SHOP_ROWS` when none shows). Every row
 * above it is open, so the level is one under that row's requirement.
 */
export const researchGateFromBanner = (firstLocked: number): ResearchGate => ({
  level:
    firstLocked >= SHOP_ROWS
      ? Number.POSITIVE_INFINITY
      : upgLvReq(firstLocked) - 1,
});

/**
 * A gain in ln units from the levels before a purchase to the levels after,
 * named for the reason text (the Knowledge rate's term, #253; the Slot,
 * Plate, Shaker and cheaper-upgrade terms, #256).
 */
export type UpgradeTerm = {
  /** What the gain is, in the reason text: "Knowledge", "Slots", ... */
  readonly label: string;
  readonly gain: (
    before: readonly number[],
    after: readonly number[]
  ) => number;
};

/** One part of a pick's gain, in ln units. */
export type GainPart = { readonly label: string; readonly gain: number };

/** What the optimizer needs: the Save's station with upgrade levels by id. */
export type Shop = {
  /** Upgrade levels by id (`Sushi[2]`), with Auto's confirmed purchases laid over. */
  readonly levels: readonly number[];
  readonly bucks: number;
  readonly gate: ResearchGate;
  readonly station: SushiStationData;
  /**
   * The best Combo when Auto knows a higher one than the Save's
   * `Sushi[4][8]`: a record it made on screen (#264). Unset: the Save's.
   */
  readonly bestCombo?: number;
};

export type ShopOptions = {
  /** Bucks never spent: this many hours of bucks income (default 0). */
  readonly reserveHours?: number;
  /** Positions not to pick (a row that refused a click this visit). */
  readonly exclude?: ReadonlySet<number>;
  readonly extraTerms?: readonly UpgradeTerm[];
};

/** The shop from the parsed Save, gated by the Save's Research. */
export const shopFromSave = (
  station: SushiStationData,
  levels: readonly number[] = station.upgradeLevels,
  bestCombo?: number
): Shop => ({
  levels,
  bucks: station.bucks,
  gate: researchGateFromSave(station),
  station,
  ...(bestCombo === undefined ? {} : { bestCombo }),
});

/** Bucks and Progress per hour at some upgrade levels, the rest of the Save fixed. */
export type ShopMetrics = {
  readonly bucksPerHour: (levels: readonly number[]) => number;
  readonly progressPerHour: (levels: readonly number[]) => number;
};

/** The best Combo the Save keeps (`Sushi[4][8]`). */
export const savedBestCombo = (station: SushiStationData): number =>
  Number(
    (
      station.rawSushiData as readonly (readonly unknown[])[] | undefined
    )?.[4]?.[8] ?? 0
  ) || 0;

/**
 * The Save with `sparks` Sparks (`Sushi[4][2]`, ADR 0022): the parsed count
 * and the raw array the bucks formulas read both changed, nothing else.
 */
export const withSparks = (
  station: SushiStationData,
  sparks: number
): SushiStationData => {
  const raw = Array.isArray(station.rawSushiData)
    ? [...(station.rawSushiData as unknown[])]
    : [];
  const stats = Array.isArray(raw[4]) ? [...(raw[4] as unknown[])] : [];
  stats[2] = sparks;
  raw[4] = stats;
  return { ...station, sparks, rawSushiData: raw };
};

/**
 * Bucks and Progress per hour of the Save at some levels. `bestCombo`: a
 * best Combo Auto made on screen since the Save (#264); the higher of it and
 * the Save's sets the Combo multi. `sparks`: the Sparks to count the Fire
 * effects at (ADR 0022; unset: the Save's).
 */
export const shopMetrics = (
  saved: SushiStationData,
  bestCombo?: number,
  sparks?: number
): ShopMetrics => {
  const station = sparks === undefined ? saved : withSparks(saved, sparks);
  const raw = station.rawSushiData;
  const knowledge = knowledgeBonusTotals(raw);
  const unique = computeUniqueSushi(raw);
  const sushi = raw as readonly (readonly number[])[];
  const board: Board = boardFromSave({
    tiers: sushi[0] ?? [],
    plates: sushi[1] ?? [],
    fires: sushi[3] ?? [],
  });
  // The best Combo's bucks multi (#244 live: the game showed 1.33e34/hr,
  // the Board alone 1.83e33, best Combo 692 = 8.11x). A record Auto just
  // made counts at once, before a Save shows it (#264: 1.54e34/h was shown
  // where the game showed 8.37e34/h).
  const best = Math.max(savedBestCombo(station), bestCombo ?? 0);
  return {
    bucksPerHour: (levels) =>
      totalBucksPerHr(raw, levels, unique, knowledge, station.externalSources) *
      (upgradeOwned(levels, SUSHI_UPGRADE.comboMeter) ? comboMulti(best) : 1),
    // The Cooks Auto really makes an hour at the Tier it really cooks
    // (ADR 0015, #263): fuel over the cap is worth nothing, and `c*` counts
    // only when it changes the Tier cooked.
    progressPerHour: (levels) =>
      cookProgressPerHour(
        stationModelFromSave({ ...station, upgradeLevels: [...levels] }),
        board
      ),
  };
};

/**
 * The station with a read Board laid over the Save's (#277): the Save trails
 * the screen by minutes, so after a Burst or a Consolidation its Board still
 * holds the old sushi. Each position takes the read's Plate and sushi; an
 * Unreadable Slot keeps the Save's Tier (none if the Save has it empty).
 * The Fires are the Board's. A Tier on the Board past the Save's unique
 * sushi counts as made, with every Tier below it (`Sushi[5]`).
 */
export const stationWithBoard = (
  station: SushiStationData,
  board: Board
): SushiStationData => {
  const raw = (
    Array.isArray(station.rawSushiData) ? station.rawSushiData : []
  ) as readonly unknown[];
  const saved = (index: number): number[] =>
    Array.isArray(raw[index]) ? [...(raw[index] as number[])] : [];
  const savedTiers = saved(0);
  const tiers = savedTiers.slice();
  const plates = saved(1);
  board.positions.forEach((p, i) => {
    if (p.kind === "locked") {
      tiers[i] = -1;
      plates[i] = -1;
      return;
    }
    plates[i] = p.plate;
    tiers[i] =
      p.sushi === null
        ? -1
        : p.sushi === "unreadable"
          ? (savedTiers[i] ?? -1)
          : p.sushi - 1;
  });
  const highest = Math.max(0, ...tiers.map((t) => t + 1));
  const discovery = saved(5);
  for (let t = 0; t < highest; t++) {
    if ((discovery[t] ?? -1) < 0) {
      discovery[t] = 0;
    }
  }
  const sushi = [...raw];
  sushi[0] = tiers;
  sushi[1] = plates;
  sushi[3] = [...board.fires];
  sushi[5] = discovery;
  return { ...station, rawSushiData: sushi };
};

/** Sasaphrax Saffron: each of its Q adds an hour to a Saffron use. */
const SASAPHRAX_SAFFRON = 22;

/**
 * What one Saffron use pays (#244): `round(1 + Q(Sasaphrax Saffron))` hours
 * of bucks at the bucks per hour (docs/game-data/sushi-station.md; the game
 * uses the current Board, this the Save's).
 */
export const saffronBucks = (
  station: SushiStationData,
  levels: readonly number[],
  bestCombo?: number
): number =>
  Math.round(1 + upgradeQTY(SASAPHRAX_SAFFRON, levels)) *
  shopMetrics(station, bestCombo).bucksPerHour(levels);

/** One level of one row, with the level-0 rows above it it needs first. */
export type UpgradePick = {
  /** Shop position of the row bought for its gains. */
  readonly position: number;
  readonly id: number;
  readonly name: string;
  /** The level the row goes to. */
  readonly level: number;
  /**
   * Every purchase in order: the level-0 rows above (each to level 1), then
   * the row itself. One entry when nothing gates it.
   */
  readonly buys: readonly { position: number; id: number; cost: number }[];
  /** Bucks for all of `buys`. */
  readonly cost: number;
  /** The row's own gain in ln units (bucks/hr + Progress/hr + extra terms). */
  readonly gain: number;
  /** The non-zero parts `gain` is the sum of: "bucks/hr", "Progress/hr" and each extra term's label. */
  readonly parts: readonly GainPart[];
  /** `gain / cost`. */
  readonly score: number;
  readonly mustHave: boolean;
};

/** Why a row cannot be a candidate now. */
export type RowState =
  | { readonly kind: "open" }
  | { readonly kind: "owned" }
  | { readonly kind: "maxed" }
  | { readonly kind: "locked"; readonly research: number };

const levelOf = (levels: readonly number[], id: number): number =>
  levels[id] ?? 0;

export const rowState = (shop: Shop, position: number): RowState => {
  const id = idAt(position);
  const max = maxLevel(id);
  if (max <= 0) {
    return { kind: "maxed" };
  }
  if (shop.gate.level < upgLvReq(position)) {
    return { kind: "locked", research: upgLvReq(position) };
  }
  if (levelOf(shop.levels, id) >= max) {
    return { kind: max === 1 ? "owned" : "maxed" };
  }
  return { kind: "open" };
};

/**
 * The candidate for one more level of row `position`, or null when it is
 * locked or maxed. A row behind level-0 rows brings them along to level 1,
 * their costs summed, and is scored by its own gain alone.
 */
export const candidateFor = (
  shop: Shop,
  position: number,
  metrics: ShopMetrics = metricsOf(shop),
  extraTerms: readonly UpgradeTerm[] = []
): UpgradePick | null => {
  if (rowState(shop, position).kind !== "open") {
    return null;
  }
  const chain: number[] = [];
  for (let q = position - 1; q >= 0; q--) {
    if (levelOf(shop.levels, idAt(q)) >= 1) {
      break;
    }
    if (maxLevel(idAt(q)) < 1) {
      return null;
    }
    chain.unshift(q);
  }
  const knowledge = knowledgeBonusTotals(shop.station.rawSushiData);
  const unique = computeUniqueSushi(shop.station.rawSushiData);
  // upgCost takes levels in id order and the shop position.
  let levels = [...shop.levels];
  const buys: { position: number; id: number; cost: number }[] = [];
  for (const q of [...chain, position]) {
    const id = idAt(q);
    const cost = upgCost(q, levels, knowledge, unique);
    buys.push({ position: q, id, cost });
    levels = levels.slice();
    levels[id] = levelOf(levels, id) + 1;
  }
  const before = levels.slice();
  const id = idAt(position);
  before[id] = levelOf(before, id) - 1;
  const parts: GainPart[] = [
    {
      label: "bucks/hr",
      gain: lnRatio(metrics.bucksPerHour(levels), metrics.bucksPerHour(before)),
    },
    {
      label: "Progress/hr",
      gain: lnRatio(
        metrics.progressPerHour(levels),
        metrics.progressPerHour(before)
      ),
    },
    ...extraTerms.map((term) => ({
      label: term.label,
      gain: term.gain(before, levels),
    })),
  ].filter((p) => p.gain !== 0);
  const gain = parts.reduce((sum, p) => sum + p.gain, 0);
  const cost = buys.reduce((sum, b) => sum + b.cost, 0);
  return {
    position,
    id,
    name: upgradeName(id),
    level: levelOf(shop.levels, id) + 1,
    buys,
    cost,
    gain,
    parts,
    score: cost > 0 ? gain / cost : 0,
    mustHave: MUST_HAVE_IDS.includes(id),
  };
};

/** A shop's bucks and Progress per hour, with Auto's best Combo when it has one. */
export const metricsOf = (shop: Shop): ShopMetrics =>
  shopMetrics(shop.station, shop.bestCombo);

/** Every row's candidate (open rows only), in shop order. */
export const upgradeCandidates = (
  shop: Shop,
  options: ShopOptions = {}
): UpgradePick[] => {
  const metrics = metricsOf(shop);
  const out: UpgradePick[] = [];
  for (let p = 0; p < SHOP_ROWS; p++) {
    if (options.exclude?.has(p)) {
      continue;
    }
    const c = candidateFor(shop, p, metrics, options.extraTerms);
    if (c !== null) {
      out.push(c);
    }
  }
  return out;
};

/** Bucks kept back: `reserveHours` of bucks income at the current levels. */
export const reserveOf = (shop: Shop, reserveHours = 0): number =>
  reserveHours > 0
    ? reserveHours * metricsOf(shop).bucksPerHour(shop.levels)
    : 0;

/**
 * What to do with the bucks now. `buy`: the pick fits above the reserve.
 * `save`: a Must-have is open but does not fit yet; nothing else is bought.
 * `wait`: nothing worth buying fits; `next` is the best pick that does not.
 */
export type ShopDecision =
  | {
      readonly kind: "buy";
      readonly pick: UpgradePick;
      readonly reason: string;
    }
  | {
      readonly kind: "save";
      readonly pick: UpgradePick;
      /** Bucks still missing above the reserve. */
      readonly short: number;
      readonly reason: string;
    }
  | {
      readonly kind: "wait";
      readonly next: UpgradePick | null;
      readonly reason: string;
    };

const amount = (n: number): string =>
  !Number.isFinite(n)
    ? String(n)
    : Math.abs(n) >= 1e6
      ? n.toExponential(2)
      : `${Math.round(n)}`;

const chainText = (pick: UpgradePick): string =>
  pick.buys.length > 1
    ? ` (with ${pick.buys
        .slice(0, -1)
        .map((b) => upgradeName(b.id))
        .join(", ")} first)`
    : "";

const percent = (gain: number): string => `${(gain * 100).toFixed(3)}%`;

/**
 * The smallest gain worth bucks (#263): one that the reason text would show
 * as 0.000%. Live (#244 pass 2) Fastburn Fuel I was bought seven times at a
 * shown 0.000%: its fuel went over the cap, and the greedy pick took any
 * positive gain that fit rather than keep the bucks.
 */
export const MIN_PICK_GAIN = 5e-6;

/** What a pick's gain is made of, largest part first: "Progress/hr 0.120%, Slots 0.010%". */
const partsText = (pick: UpgradePick): string =>
  [...pick.parts]
    .sort((a, b) => b.gain - a.gain)
    .map((p) => `${p.label} ${percent(p.gain)}`)
    .join(", ");

const orList = (items: readonly string[]): string =>
  items.length <= 1
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;

const best = (list: readonly UpgradePick[]): UpgradePick | null =>
  list.reduce<UpgradePick | null>(
    (a, c) => (a === null || c.score > a.score ? c : a),
    null
  );

/** The next purchase: the first open Must-have, else the best gain per cost. */
export const decideUpgrade = (
  shop: Shop,
  options: ShopOptions = {}
): ShopDecision => {
  const reserve = reserveOf(shop, options.reserveHours);
  const spendable = shop.bucks - reserve;
  const candidates = upgradeCandidates(shop, options);
  const reserveText =
    reserve > 0 ? ` above the ${amount(reserve)} reserve` : "";

  for (const id of MUST_HAVE_IDS) {
    if (levelOf(shop.levels, id) >= 1) {
      continue; // owned: Tier Vision's further levels are scored like any row
    }
    const must = candidates.find((c) => c.id === id);
    if (must === undefined) {
      continue; // owned, Research-locked (blocks nothing) or refused this visit
    }
    if (must.cost <= spendable) {
      return {
        kind: "buy",
        pick: must,
        reason: `Must-have ${must.name}${chainText(must)} for ${amount(must.cost)} of ${amount(shop.bucks)} bucks${reserveText}`,
      };
    }
    return {
      kind: "save",
      pick: must,
      short: must.cost - spendable,
      reason: `saving for Must-have ${must.name}${chainText(must)}: ${amount(must.cost)} bucks, ${amount(Math.max(0, spendable))} spendable${reserveText}; nothing else is bought until then`,
    };
  }

  const worth = candidates.filter(
    (c) => c.score > 0 && c.gain >= MIN_PICK_GAIN
  );
  const pick = best(worth.filter((c) => c.cost <= spendable));
  if (pick !== null) {
    return {
      kind: "buy",
      pick,
      reason: `${pick.name} Lv ${pick.level}${chainText(pick)}: best gain per cost, ${percent(pick.gain)} (${partsText(pick)}) for ${amount(pick.cost)} bucks${reserveText}`,
    };
  }
  const next = best(worth);
  return {
    kind: "wait",
    next,
    reason:
      next === null
        ? `nothing in the shop adds ${orList(["bucks", "Progress", ...(options.extraTerms ?? []).map((t) => t.label)])}`
        : `nothing fits: the best pick, ${next.name} Lv ${next.level}, costs ${amount(next.cost)}, ${amount(Math.max(0, spendable))} spendable${reserveText}`,
  };
};

/** The shop after buying a pick: its rows one level up, its cost spent. */
export const applyPick = (shop: Shop, pick: UpgradePick): Shop => {
  const levels = [...shop.levels];
  for (const b of pick.buys) {
    levels[b.id] = levelOf(levels, b.id) + 1;
  }
  return { ...shop, levels, bucks: shop.bucks - pick.cost };
};

/** At most this many picks in one shopping plan. */
export const MAX_SHOPPING_PICKS = 200;

/**
 * Every purchase in order until the bucks run out (the Advisor's list and
 * the `upgrade` mode's buy list), and what stops it.
 */
export const planShopping = (
  shop: Shop,
  options: ShopOptions = {}
): { picks: UpgradePick[]; end: ShopDecision } => {
  const picks: UpgradePick[] = [];
  let now = shop;
  for (let i = 0; i < MAX_SHOPPING_PICKS; i++) {
    const d = decideUpgrade(now, options);
    if (d.kind !== "buy") {
      return { picks, end: d };
    }
    picks.push(d.pick);
    now = applyPick(now, d.pick);
  }
  return { picks, end: decideUpgrade(now, options) };
};
