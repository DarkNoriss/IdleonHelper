// PROTOTYPE (#219): throwaway stand-ins for the Advisor's numbers, computed
// from the Save alone. The real ones come from the rules module, the planner
// (ADR 0009), Progress (ADR 0010) and the upgrade optimizer (#217). Lives on a
// throwaway branch only; never merge into main.
import {
  computeOrangeFireSum,
  computeUniqueSushi,
  currencyPerTier,
  fireplaceEffectBase,
  fuelCapacity,
  fuelCostPerTier,
  fuelGenPerHr,
  knowledgeBonusTotals,
  SLOT_TO_UPG,
  SUSHI_UPG,
  slotEffectBase,
  totalBucksPerHr,
  upgCost,
  upgLvReq,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import { computeSushiPath } from "@/parsers/sushi-station-optimizer";
import type { SushiStationData } from "@/types/sushi-station";

/** Where a value comes from: the Save alone, or a Board read of the Game window. */
export type Source = "save" | "board";

export type Cell = {
  pos: number;
  /** 0-based Tier, -1 empty. */
  tier: number;
  /** -1 locked position, 0 regular, 1 Hot, 2 Cold, 3 Milktoast. */
  plate: number;
  /** Fire under the column: -1 none, 0 Charcoal, 1 Barium, 2 Copper, 3 Lithium, 4 Potassium. */
  fire: number;
  /** Plate x Fire bucks multiplier of the position. */
  mult: number;
};

export type MustHave = {
  name: string;
  owned: boolean;
  unlocked: boolean;
  cost: number;
};

export type AdvisorModel = {
  isDemo: boolean;
  bucks: number;
  bucksPerHr: number;
  fuel: number;
  fuelCap: number;
  fuelPerHr: number;
  researchLevel: number;
  ownedSlots: number;
  emptySlots: number;
  maxCookTier: number;
  cookTier: number;
  cookCost: number;
  bottleneck: "fuel" | "slots" | "none";
  bottleneckWhy: string;
  /** Hours until the next Cook can happen (0 = now, Infinity = needs a Slot). */
  nextCookInHrs: number;
  board: Cell[];
  parked: Cell[];
  parkedMoves: number;
  parkedGainPct: number;
  parkedWhy: string;
  nextUpgrade: {
    name: string;
    toLevel: number;
    cost: number;
    affordable: boolean;
    hrsToAfford: number;
    why: string;
    mustHave: boolean;
  } | null;
  mustHaves: MustHave[];
  progress: number;
};

export const FIRE_NAMES = [
  "Charcoal",
  "Barium",
  "Copper",
  "Lithium",
  "Potassium",
] as const;
export const PLATE_NAMES = ["regular", "Hot", "Cold", "Milktoast"] as const;

const MUST_HAVE_UPG: readonly [number, string][] = [
  [43, "Sushi Tier Vision"],
  [39, "Combo Meter"],
  [42, "Movement Mittens"],
  [27, "Barium Firelighter"],
  [29, "Heat of the East Wind"],
];

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export const buildAdvisorModel = (
  data: SushiStationData,
  isDemo: boolean
): AdvisorModel => {
  const sd = data.rawSushiData as Record<number, unknown>;
  const tiers = arr(sd[0]).map((t) => Number(t));
  const plates = arr(sd[1]).map((p) => Number(p));
  const fires = arr(sd[3]).map((f) => Number(f));
  const levels = data.upgradeLevels;

  const kt = knowledgeBonusTotals(data.rawSushiData);
  const unique = computeUniqueSushi(data.rawSushiData);
  const fpBase = fireplaceEffectBase(kt, data.sparks);
  const slotBase = slotEffectBase(kt);
  const fuelCap = fuelCapacity(levels, kt, data.hasBundleV);
  const fuelPerHr = fuelGenPerHr(
    levels,
    data.rawSushiData,
    kt,
    computeOrangeFireSum(data.rawSushiData, fpBase),
    data.hasBundleV
  );
  const bucksPerHr = totalBucksPerHr(
    data.rawSushiData,
    levels,
    unique,
    kt,
    data.externalSources
  );

  const board: Cell[] = Array.from({ length: 120 }, (_, pos) => {
    const plate = Number.isFinite(plates[pos]) ? (plates[pos] as number) : -1;
    const fire = Number.isFinite(fires[pos % 15])
      ? (fires[pos % 15] as number)
      : -1;
    const tier = Number.isFinite(tiers[pos]) ? (tiers[pos] as number) : -1;
    let mult = 1;
    if (plate === 1) {
      mult *= 1 + 0.5 * slotBase;
    }
    if (fire === 1) {
      mult *= 1 + 1.5 * fpBase;
    }
    return { pos, tier: plate < 0 ? -1 : tier, plate, fire, mult };
  });
  const owned = board.filter((c) => c.plate >= 0);
  const empty = owned.filter((c) => c.tier < 0);

  // Cook tier: highest Tier at or below the max whose cost fits under the cap (ADR 0010).
  const maxCookTier = Math.round(upgradeQTY(6, levels));
  let cookTier = 0;
  for (let t = maxCookTier; t >= 0; t--) {
    if (fuelCostPerTier(t) <= fuelCap) {
      cookTier = t;
      break;
    }
  }
  const cookCost = fuelCostPerTier(cookTier);
  const fuel = data.fuelCurrent;

  let bottleneck: AdvisorModel["bottleneck"] = "none";
  let bottleneckWhy = "";
  let nextCookInHrs = 0;
  if (empty.length === 0) {
    bottleneck = "slots";
    nextCookInHrs = Number.POSITIVE_INFINITY;
    bottleneckWhy = `all ${owned.length} Slots are full; fuel ${Math.round((fuel / cookCost) * 100)}% of one Tier ${cookTier + 1} Cook. A Merge or a new Slot frees room.`;
  } else if (fuel < cookCost) {
    bottleneck = "fuel";
    nextCookInHrs = (cookCost - fuel) / fuelPerHr;
    bottleneckWhy = `${empty.length} empty Slots, but a Tier ${cookTier + 1} Cook costs ${Math.round(cookCost)} fuel and there is ${Math.round(fuel)}.`;
  } else {
    bottleneckWhy = `${empty.length} empty Slots and fuel for ${Math.floor(fuel / cookCost)} Cooks: nothing waits, Cook now.`;
  }

  // Parked layout: sushi sorted by bucks pair with Slots sorted by Plate x Fire.
  const slotsByMult = [...owned].sort(
    (a, b) => b.mult - a.mult || a.pos - b.pos
  );
  const sushiDesc = owned
    .map((c) => c.tier)
    .filter((t) => t >= 0)
    .sort((a, b) => b - a);
  const parkedTier = new Map<number, number>();
  slotsByMult.forEach((c, i) => parkedTier.set(c.pos, sushiDesc[i] ?? -1));
  const parked = board.map((c) =>
    c.plate < 0 ? c : { ...c, tier: parkedTier.get(c.pos) ?? -1 }
  );
  const worth = (cells: Cell[]) =>
    cells.reduce(
      (s, c) => s + (c.tier >= 0 ? currencyPerTier(c.tier) * c.mult : 0),
      0
    );
  const nowWorth = worth(board);
  const parkedWorth = worth(parked);
  const parkedGainPct = nowWorth > 0 ? (parkedWorth / nowWorth - 1) * 100 : 0;
  const parkedMoves = board.filter(
    (c, i) => c.plate >= 0 && c.tier !== parked[i]?.tier
  ).length;
  const hot = owned.filter((c) => c.plate === 1).length;
  const green = fires.filter((f) => f === 1).length;
  const top = sushiDesc[0];
  const parkedWhy =
    parkedMoves === 0
      ? "already parked: the highest sushi sit on the best Plate x Fire Slots."
      : `the highest sushi (Tier ${top === undefined ? "-" : top + 1}) go on the ${hot} Hot Plates over the ${green} Barium columns first; ${parkedMoves} Slots change.`;

  // Must-have upgrades, then the best bucks pick (stand-in for #217's greedy pick).
  const mustHaves: MustHave[] = MUST_HAVE_UPG.map(([upgIdx, name]) => {
    const shopPos = SLOT_TO_UPG.indexOf(upgIdx);
    const prevUpg = SLOT_TO_UPG[shopPos - 1];
    const unlocked =
      data.researchLevel >= upgLvReq(shopPos) &&
      (prevUpg === undefined || (levels[prevUpg] ?? 0) >= 1);
    return {
      name,
      owned: (levels[upgIdx] ?? 0) >= 1,
      unlocked,
      cost: upgCost(shopPos, levels, kt, unique),
    };
  });
  const missing = mustHaves.find((m) => !m.owned && m.unlocked);
  let nextUpgrade: AdvisorModel["nextUpgrade"] = null;
  if (missing) {
    nextUpgrade = {
      name: missing.name,
      toLevel: 1,
      cost: missing.cost,
      affordable: data.bucks >= missing.cost,
      hrsToAfford: Math.max(0, (missing.cost - data.bucks) / bucksPerHr),
      why: "a Must-have upgrade: a Script needs what it unlocks, so it goes before any bucks or fuel upgrade.",
      mustHave: true,
    };
  } else {
    const [step] = computeSushiPath({
      data,
      category: "bucks",
      maxSteps: 1,
      onlyAffordable: false,
    });
    if (step) {
      nextUpgrade = {
        name: step.name,
        toLevel: step.toLevel,
        cost: step.cost,
        affordable: data.bucks >= step.cost,
        hrsToAfford: Math.max(0, (step.cost - data.bucks) / bucksPerHr),
        why: "the most bucks/hr gained per buck spent (prototype stand-in: the real pick also counts Progress).",
        mustHave: false,
      };
    }
  }
  const progress = owned.reduce(
    (s, c) => s + (c.tier >= 0 ? 2 ** c.tier : 0),
    0
  );

  return {
    isDemo,
    bucks: data.bucks,
    bucksPerHr,
    fuel,
    fuelCap,
    fuelPerHr,
    researchLevel: data.researchLevel,
    ownedSlots: owned.length,
    emptySlots: empty.length,
    maxCookTier,
    cookTier,
    cookCost,
    bottleneck,
    bottleneckWhy,
    nextCookInHrs,
    board,
    parked,
    parkedMoves,
    parkedGainPct,
    parkedWhy,
    nextUpgrade,
    mustHaves,
    progress,
  };
};

/** Demo Save so the prototype renders without a signed-in account. Made-up numbers. */
export const demoSushiStation = (): SushiStationData => {
  const levels = SUSHI_UPG.map(() => 0);
  const set = (i: number, lv: number) => {
    levels[i] = lv;
  };
  set(0, 40);
  set(14, 12);
  set(6, 30);
  set(1, 60);
  set(2, 30);
  set(3, 10);
  set(8, 40);
  set(43, 3);
  set(39, 1);
  set(42, 0);
  set(27, 1);
  set(29, 1);
  const tiers: number[] = [];
  const plates: number[] = [];
  for (let i = 0; i < 120; i++) {
    const ownedPos = i < 62;
    plates.push(ownedPos ? (i % 15 < 2 && i < 60 ? 1 : 0) : -1);
    tiers.push(
      ownedPos ? ((i * 7) % 11 === 0 ? -1 : 30 - ((i * 13) % 24)) : -1
    );
  }
  const fires = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -1, -1];
  return {
    upgradeLevels: levels,
    bucks: 4.2e12,
    researchLevel: 52,
    knowledgeCat6Total: 0,
    rogBonus26: 0,
    rawSushiData: [
      tiers,
      plates,
      levels,
      fires,
      [900, 0, 120, 4.2e12],
      [],
      [],
      [],
    ],
    hasBundleV: false,
    sparks: 120,
    fuelCurrent: 900,
    externalSources: {
      hasBundleV: false,
      atom14: 0,
      sailing39: 0,
      arcade67: 0,
      gridBonus189: 0,
      mineheadBonus11: 0,
      gamingSuperBit67: 0,
      buttonBonus2: 0,
      eventShopBonus45: 0,
    },
  };
};
