// ---------------------------------------------------------------------------
// Data tables
// ---------------------------------------------------------------------------

// Each entry: [name, maxLv, costBase, bonusPerLv, costDN, description]
// Indices used by formulas: [1] maxLv, [2] costBase, [3] bonusPerLv, [4] costDN
export const SUSHI_UPG: readonly (readonly [
  string,
  number,
  number,
  number,
  number,
  string,
])[] = [
  ["Sushi Slot", 50, 3.5, 1, 0, "Adds a new slot for your Sushi Station!"],
  ["Fuel Capacity I", 9999, 1.08, 50, 0, "+{ max Fuel Capacity!"],
  [
    "Fuel Capacity II",
    9999,
    1.1,
    200,
    0,
    "+{ max Fuel Capacity, and a unique @ $x Fuel Cap bonus!",
  ],
  [
    "Fuel Capacity III",
    9999,
    1.12,
    1500,
    0,
    "+{ max Fuel Capacity, and a unique @ $x Fuel Cap bonus!",
  ],
  [
    "Fuel Capacity IV",
    9999,
    1.13,
    10_000,
    0,
    "+{ max Fuel Capacity, and a unique @ $x Fuel Cap bonus!",
  ],
  [
    "Fuel Capacity V",
    9999,
    1.15,
    50_000,
    0,
    "+{ max Fuel Capacity, and a unique @ $x Fuel Cap bonus!",
  ],
  [
    "Superior Sushi Skillz",
    45,
    3.8,
    1,
    0.2,
    "You can now click the Sushi on your fuel bar to change which sushi you cook, up to Tier $. This also increases fuel cost.",
  ],
  [
    "Quality Freshness",
    25,
    6.5,
    1,
    0,
    "{% chance for freshly cooked Sushi to be +1 higher Tier! Cook T1, get T2!",
  ],
  [
    "Fastburn Fuel I",
    9999,
    1.1,
    15,
    0,
    "+{% faster Fuel generation! @ Your current rate is $",
  ],
  [
    "Fastburn Fuel II",
    9999,
    1.12,
    100,
    0,
    "+{% faster Fuel generation, and a unique @ $x Fuel Generation multi bonus!",
  ],
  [
    "Fastburn Fuel III",
    9999,
    1.14,
    750,
    0,
    "+{% faster Fuel generation, and a unique @ $x Fuel Generation multi bonus!",
  ],
  [
    "Fastburn Fuel IV",
    9999,
    1.16,
    5000,
    0,
    "+{% faster Fuel generation, and a unique @ $x Fuel Generation multi bonus!",
  ],
  [
    "Fastburn Fuel V",
    9999,
    1.17,
    25_000,
    0,
    "+{% faster Fuel generation, and a unique @ $x Fuel Generation multi bonus!",
  ],
  [
    "Seared Knowledge",
    1,
    1.1,
    1,
    1.5,
    "Whenever a sushi is created in any way, that sushi type gains +1 EXP. Level up sushi for unique knowledge bonuses!",
  ],
  [
    "Hot Slot",
    20,
    20.0,
    1,
    0,
    "Adds a new SPECIAL slot for your Sushi Station... the Hot Plate! Sushi on these slots generate $x more Bucks!",
  ],
  [
    "Cold Slot",
    8,
    150,
    1,
    0,
    "Adds a new SPECIAL slot for your Sushi Station... the Cold Plate! Sushi on these slots generate +$ EXP/day for ALL sushi lower tiered than this one!",
  ],
  [
    "Milktoast Slot",
    12,
    70.0,
    1,
    0,
    "Adds a new SPECIAL slot for your Sushi Station... the Milktoast Plate! Sushi on these slots generate +$ EXP/day",
  ],
  [
    "Salt Shaker",
    1,
    1.1,
    1,
    2,
    "Click to use once per day. When used, all sushi have a chance of getting a Tier Up! By default, you get +1 shaker use every day, just sayin'.",
  ],
  [
    "Pepper Shaker",
    1,
    1.1,
    1,
    3,
    "Click to use once per day. When used, all sushi have a chance to be Perfecto'd, which means its Knowledge Bonus is 2x bigger!",
  ],
  [
    "Saffron Shaker",
    1,
    1.1,
    1,
    4,
    "Click to use once per day. When used, all sushi generate 1 hour's worth of Bucks!",
  ],
  [
    "Shake N' Bake",
    10,
    100.0,
    1,
    0,
    "Whenever you use any Shaker, you instantly generate 1 hour's worth of Fuel! Also, {% chance to get 10 hour's worth instead!",
  ],
  [
    "Bottomless Shakers",
    20,
    12.0,
    1,
    0,
    "Whenever you use any Shaker, there's a {% chance to get another usage! Free use, basically...",
  ],
  [
    "Sasaphrax Saffron",
    23,
    11.0,
    1,
    0,
    "Saffron Shaker now generates $ hour's worth of Bucks, not just 1 hour!",
  ],
  [
    "Charcoal Fireplace",
    15,
    40.0,
    1,
    0,
    "Unlock a new Fireplace! This default red charcoal fire increases Fuel generation by +1% per Tier of Sushi in the column above it.",
  ],
  [
    "Copper Firelighter",
    1,
    1.1,
    1,
    3,
    "Fireplaces can be changed to blue. Sushi above blue fires have a {% chance of getting +2 tiers instead of +1, so long as it's not your highest tier.",
  ],
  [
    "Potassium Firelighter",
    1,
    1.1,
    1,
    5,
    "Fireplaces can be changed to purple, which each give +1/sec @ $",
  ],
  [
    "Lithium Firelighter",
    1,
    1.1,
    1,
    4,
    "Fireplaces can be changed to pink. Sushi above pink fires generate $x more Knowledge EXP by all methods and means of doing so! Think about it.",
  ],
  [
    "Barium Firelighter",
    1,
    1.1,
    1,
    2,
    "Fireplaces can be changed to green. Sushi above green fires generate $x more Bucks.",
  ],
  [
    "Overtuned Fuel",
    1,
    1.1,
    1,
    0,
    "When you generate fuel while at max capacity, you get +1 @ $",
  ],
  [
    "Heat of the East Wind",
    1,
    1.1,
    1,
    0,
    "When a sushi is combined, it tiers-up the sushi to its right, but only if that sushi is lower tiered. @ This only works on sushi Tier $ and lower.",
  ],
  [
    "Customer Surcharge I",
    9999,
    1.14,
    2,
    0,
    "All your sushi generate Bucks based on their tier. Higher tier sushi generate way more! @ This upgrade boosts all Bucks generated by +{%",
  ],
  [
    "Customer Surcharge II",
    9999,
    1.16,
    3,
    0,
    "All your sushi generate +{% more Bucks! Also, each unique sushi you create gives a 1.10x multiplicative bonus to Bucks generated, did you know that?",
  ],
  [
    "Customer Surcharge III",
    9999,
    1.17,
    5,
    0,
    "All your sushi generate +{% more Bucks!",
  ],
  [
    "Customer Surcharge IV",
    9999,
    1.19,
    10,
    0,
    "All your sushi generate +{% more Bucks!",
  ],
  [
    "Customer Surcharge V",
    9999,
    1.2,
    20,
    0,
    "All your sushi generate +{% more Bucks!",
  ],
  [
    "Quickpay Fee",
    120,
    2.0,
    1,
    0,
    "When a sushi is created, it instantly generates { minute's worth of Bucks!",
  ],
  [
    "Wholesale Pricing",
    9999,
    1.15,
    1,
    0,
    "All upgrades are $% cheaper, now and forever!",
  ],
  [
    "2nd Degree Searing",
    9999,
    1.35,
    1,
    0,
    "Newly created Sushi generate +$ exp, instead of just +1 EXP. This is of course multiplied by all knowledge EXP multi's",
  ],
  [
    "3rd Degree Searing",
    9999,
    1.15,
    1,
    0,
    "Boosts all Sushi EXP gained from all sources by +{% . That includes newly created Sushi and EXP from Cold and Milktoast plates.",
  ],
  [
    "Combo Meter",
    1,
    1.1,
    1,
    0,
    "Adds the COMBO METER: merging sushi in quick succession builds a Combo, and your best Combo gives a permanent Bucks multi.",
  ],
  ["No Tax on Tips", 9999, 1.2, 2, 0, "Multiplies all Bucks earned by }x"],
  [
    "Hourly Wage Meter",
    9999,
    1.08,
    1,
    0,
    "Adds a display to the Top Right of the Sushi Station which shows total Hourly Bucks generated by all your sushi. @ Also, +{% total Bucks generated by all sushi!",
  ],
  [
    "Movement Mittens",
    1,
    1.1,
    1,
    0.3,
    "Adds the MOVE button. Enabling this option lets you drag the SLOTS themselves around your Sushi Station, instead of the sushi.",
  ],
  [
    "Sushi Tier Vision",
    9999,
    1.2,
    2,
    0,
    "Adds a toggle button to the Top Left of the Sushi Station. Click it to show Sushi Tiers numerically, can be turned off any time. @ Also, +{% total Bucks generated by all sushi!",
  ],
  [
    "Sushi Service Bonuses",
    1,
    1.1,
    1,
    0,
    "Creating a new sushi type gives a new IdleOn bonus for the REST of the game! Check them out in the BONUS tap, top right corner.",
  ],
  [
    "Rift Guy's Upgrade",
    0,
    1.1,
    1,
    0,
    "I've got my hands in everything! Minehead, farming, the rift... so yea, of course I'm in the Sushi biz too, don't be so shocked.",
  ],
] as const;

// Shop position -> SUSHI_UPG id: the game's `research[32]`, 46 rows (game
// 2.3.562, docs/game-data/sushi-station.md; Combo Meter, id 39, sits at
// position 12). Position sets the cost and the Research level, id the effect.
export const SLOT_TO_UPG: readonly number[] = [
  41, 8, 44, 1, 30, 9, 0, 6, 2, 43, 17, 31, 39, 14, 42, 13, 23, 35, 10, 3, 20,
  32, 7, 18, 16, 27, 29, 11, 36, 21, 4, 37, 24, 19, 15, 12, 22, 33, 28, 26, 5,
  25, 40, 38, 34, 45,
] as const;

// Maps 0-based sushi Tier (0..58) to its Knowledge category (0..10).
// Source: the game's `Research[33]` list (59 entries, game code, #245).
// Tiers 60-64 (0-based 59..63) are missing from it; the game reads them as
// category 0 (bucks).
export const TIER_TO_KNOWLEDGE_CAT: readonly number[] = [
  0, 1, 2, 0, 2, 3, 1, 0, 2, 4, 3, 0, 1, 5, 2, 4, 3, 0, 6, 3, 2, 5, 1, 4, 0, 6,
  2, 7, 3, 5, 1, 6, 0, 4, 8, 2, 7, 5, 6, 3, 1, 8, 4, 9, 2, 7, 5, 8, 3, 10, 6, 9,
  8, 10, 3, 5, 8, 7, 5,
] as const;

// What each Knowledge category gives per level (`Research[34]`, game text).
export const KNOWLEDGE_CAT_TEXT: readonly string[] = [
  "+% more Bucks generated",
  "+% bonus Knowledge XP",
  "+% chance for +1 Tier for cooked sushi",
  "x higher Fuel Capacity",
  "+% faster Fuel generation",
  "+% chance for free shaker usage",
  "+% cheaper upgrades",
  "x faster Fuel generation",
  "+% bigger effects from Slots",
  "+% bigger effects from Fireplaces",
  "x higher chance to Perfecto all sushi",
] as const;

// Base value per Knowledge category (`Research[35]`, 11 entries).
export const KNOWLEDGE_CAT_VALUE: readonly number[] = [
  20, 2, 0.1, 10, 3, 0.05, 1, 2, 0.2, 0.2, 100,
] as const;

// Ring of Glory bonus values indexed by uniqueSushi position (54 entries used by sushi formulas).
export const ROG_BONUS_QTY: readonly number[] = [
  100, 30, 2, 2, 2, 1, 30, 30, 1, 30, 100, 25, 50, 1, 20, 25, 50, 1, 20, 1, 200,
  3, 1, 1, 2, 30, 25, 50, 100, 100, 1, 50, 100, 3, 50, 100, 1, 40, 25, 100, 1,
  100, 20, 50, 50, 25, 30, 50, 10, 10, 10, 10, 50, 1, 1, 25, 2, 30, 10,
] as const;

// Bucks generated per tier for tiers 0..9 (tiers >= 10 use a formula).
export const CURRENCY_PER_TIER: readonly number[] = [
  1, 3, 8, 20, 50, 115, 250, 560, 1220, 2650,
] as const;

export const MAX_SLOTS = 120;
// Tiers the game keeps Knowledge for: its `MaxTier` is 63 (0-based), and the
// category totals loop `0..MaxTier` (game code, #245).
export const KNOWLEDGE_TIERS = 64;

// ---------------------------------------------------------------------------
// Leaf helper functions (no dependencies on later-task functions)
// ---------------------------------------------------------------------------

// Game's truncated log10 helper (formulas.js:57-59).
export function getLOG(x: number): number {
  return Math.log(Math.max(x, 1)) / 2.302_59;
}

// The game's `UpgradeQTY`: an upgrade's quantity at its level, twice that when
// `doubled` (the ids of `Spelunk[52]`) lists it. Like the game it does not ask
// whether the id takes a Doubler (docs/game-data/sushi-station.md, "Doublers").
export function upgradeQTY(
  upgIdx: number,
  upgLevels: readonly number[],
  doubled: readonly number[]
): number {
  const lv = Number(upgLevels[upgIdx]) || 0;
  return (
    (SUSHI_UPG[upgIdx]?.[3] || 0) * lv * (doubled.includes(upgIdx) ? 2 : 1)
  );
}

// Returns the SUSHI_UPG index for a given slot (sushi.js:92-94).
export function slotUpgIdx(slot: number): number {
  return SLOT_TO_UPG[slot] as number;
}

// Returns the research level required to unlock the given slot (sushi.js:74-78).
export function upgLvReq(t: number): number {
  return Math.floor(
    1 +
      Math.min(2, t) +
      Math.min(4, t) +
      (3 * t -
        Math.max(0, t - 4) -
        Math.max(0, t - 8) +
        Math.floor(t / 6) +
        Math.floor(t / 17))
  );
}

// Returns bucks generated per hour for a single tier (sushi.js:57-61).
export function currencyPerTier(tier: number): number {
  if (tier < 10) {
    return CURRENCY_PER_TIER[tier] || 0;
  }
  if (tier < 16) {
    return (2.46 - tier / 100) ** tier + 5 * tier + tier ** 2;
  }
  return 2.31 ** tier;
}

// Returns fuel cost for unlocking a tier (sushi.js:63-66).
export function fuelCostPerTier(tier: number): number {
  if (tier === 5) {
    return 176;
  }
  return 10 * 1.83 ** tier - tier ** 2;
}

// Returns Ring of Glory bonus for position idx when uniqueSushi threshold is met (sushi.js:18-21).
export function rogBonusQTY(idx: number, uniqueSushi: number): number {
  if (uniqueSushi > idx) {
    return ROG_BONUS_QTY[idx] || 0;
  }
  return 0;
}

// Builds a per-position array of ROG bonuses based on current uniqueSushi count (sushi.js:24-28).
export function buildRogArray(uniqueSushi: number): number[] {
  return Array.from({ length: ROG_BONUS_QTY.length }, (_, i) =>
    uniqueSushi > i ? ROG_BONUS_QTY[i] || 0 : 0
  );
}

// ---------------------------------------------------------------------------
// Save-data helpers (depend on sushiData structure)
// ---------------------------------------------------------------------------

// Counts consecutive discovered tiers in Sushi[5] (sushi.js:44-53).
// Returns 0 if Sushi[5] is missing or not an array.
export function computeUniqueSushi(sushiData: unknown): number {
  const tiers = (sushiData as { 5?: unknown } | null | undefined)?.[5];
  if (!Array.isArray(tiers)) {
    return 0;
  }
  let count = 0;
  for (let i = 0; i < tiers.length; i++) {
    if ((Number(tiers[i]) || 0) >= 0) {
      count = i + 1;
    } else {
      break;
    }
  }
  return count;
}

// Returns the knowledge bonus for a specific tier (sushi.js:128-135).
// Tiers past TIER_TO_KNOWLEDGE_CAT length (59..63) default to category 0
// (sushi-bucks, value 20), as the game's `Number(undefined) || 0` does.
export function knowledgeBonusSpecific(
  tier: number,
  sushiData: unknown
): number {
  const cat = TIER_TO_KNOWLEDGE_CAT[tier] ?? 0;
  const baseVal = KNOWLEDGE_CAT_VALUE[cat] || 0;
  const sd = sushiData as { 7?: unknown; 5?: unknown } | null | undefined;
  const knowledgeLv =
    Number((sd?.[7] as unknown[] | undefined)?.[tier] ?? 0) || 0;
  const discoveryMult = Math.min(
    2,
    1 + (Number((sd?.[5] as unknown[] | undefined)?.[tier] ?? 0) || 0)
  );
  return Math.max(0, baseVal * knowledgeLv * discoveryMult * (1 + tier / 30));
}

// Sums knowledge bonuses across all tiers into 11 category buckets (sushi.js:140-147).
// Category 6 is the cost-discount input used by upgCost. Tiers 60-64 fall to
// category 0 (bucks), as in the game's `KnowledgeBonusTOT`.
export function knowledgeBonusTotals(sushiData: unknown): number[] {
  const totals = Array.from({ length: 11 }, () => 0);
  for (let tier = 0; tier < KNOWLEDGE_TIERS; tier++) {
    const cat = TIER_TO_KNOWLEDGE_CAT[tier] ?? 0;
    totals[cat] = (totals[cat] ?? 0) + knowledgeBonusSpecific(tier, sushiData);
  }
  return totals;
}

// ---------------------------------------------------------------------------
// Bucks-per-hour metric chain (Task 5)
// ---------------------------------------------------------------------------

/**
 * External save-field multipliers used by the bucks-per-hour metric chain.
 * All fields default to 0 / false, giving the lower-bound estimate per open issue #2.
 * The formulas module is purely dumb: it accepts whatever ExternalSources it receives;
 * defaults are set by the parser/optimizer caller.
 */
export type ExternalSources = {
  /** Bundle V ownership -- `(1 + min(1, hasBundleV))` factor in computeCurrencyMulti. Default false. */
  hasBundleV: boolean;
  /** `(1 + atom14/100)` factor in computeCurrencyMulti. Default 0. */
  atom14: number;
  /** `(1 + 100 * sailing39 / 100)` factor in computeCurrencyMulti. Default 0. */
  sailing39: number;
  /** `(1 + arcade67/100)` factor in computeCurrencyMulti. Default 0. */
  arcade67: number;
  /** `(1 + gridBonus189/100)` factor in computeCurrencyMulti. Default 0. */
  gridBonus189: number;
  /** `Math.max(1, Math.min(1.25, 1 + mineheadBonus11/100))` factor in computeCurrencyMulti. Default 0. */
  mineheadBonus11: number;
  /** Adds `100 * gamingSuperBit67` into surchargeSum in computeCurrencyMulti. Default 0. */
  gamingSuperBit67: number;
  /** `(1 + buttonBonus2/100)` factor in computeCurrencyMulti. Default 0. */
  buttonBonus2: number;
  /** Event Shop bonus 45 (`Sushi_Bucks`) ownership flag (0 or 1). Multiplies
   *  computeCurrencyMulti by `(1 + 100 * eventShopBonus45 / 100) = (1 + x)`.
   *  Default 0. */
  eventShopBonus45: number;
};

// Returns the fireplace-effect base multiplier from sparks and knowledge category 9 (sushi.js:212-218).
export function fireplaceEffectBase(
  knowledgeTotals: readonly number[],
  sparks: number
): number {
  const s = Math.max(sparks, 1);
  const sparkMulti =
    sparks > 0 ? 0.2 * (Math.log(s) / Math.log(2)) + getLOG(s) : 0;
  return (1 + (knowledgeTotals?.[9] || 0) / 100) * (1 + sparkMulti / 100);
}

// Returns the slot-effect base multiplier from knowledge category 8 (sushi.js:223-225).
export function slotEffectBase(knowledgeTotals: readonly number[]): number {
  return 1 + (knowledgeTotals?.[8] || 0) / 100;
}

// Returns bucks generated per hour for a single slot (sushi.js:230-244).
// Applies hot-plate and fireplace bonuses using defensive reads per open issue #3.
export function currencyPerSlot(
  slotIdx: number,
  sushiData: unknown,
  currencyMulti: number,
  knowledgeTotals: readonly number[]
): number {
  const sd = sushiData as
    | { 0?: unknown; 1?: unknown; 3?: unknown; 4?: unknown }
    | null
    | undefined;
  const tier = Number((sd?.[0] as unknown[] | undefined)?.[slotIdx]);
  if (tier < 0 || Number.isNaN(tier)) {
    return 0;
  }

  let slotDN = 1;
  if (Number((sd?.[1] as unknown[] | undefined)?.[slotIdx] ?? 0) === 1) {
    slotDN *= 1 + (50 * slotEffectBase(knowledgeTotals)) / 100;
  }
  const fireType =
    Number((sd?.[3] as unknown[] | undefined)?.[slotIdx % 15] ?? 0) || 0;
  if (fireType === 1) {
    const sparks = Number((sd?.[4] as unknown[] | undefined)?.[2] ?? 0) || 0;
    const fpBase = fireplaceEffectBase(knowledgeTotals, sparks);
    slotDN *= 1 + (150 * fpBase) / 100;
  }
  return slotDN * currencyMulti * currencyPerTier(tier);
}

// Returns the overtuned multiplier from SPA accumulated (sushi.js:294-299).
// Returns 0 if SPA is 0 or negative.
export function computeOvertunedMulti(sushiData: unknown): number {
  const sd = sushiData as { 4?: unknown } | null | undefined;
  const spa = Number((sd?.[4] as unknown[] | undefined)?.[1] ?? 0) || 0;
  if (spa <= 0) {
    return 0;
  }
  const x = Math.max(spa / 1e6, 1);
  return 5 * (Math.log(x) / Math.log(2)) + 10 * getLOG(x);
}

// Returns the combined currency multiplier from all sources (sushi.js:249-277).
// uniqueSushi is the scalar count from computeUniqueSushi(), not an array.
export function computeCurrencyMulti(
  upgLevels: readonly number[],
  doubled: readonly number[],
  sushiData: unknown,
  uniqueSushi: number,
  knowledgeTotals: readonly number[],
  externalSources: ExternalSources
): number {
  const arcade67 = externalSources?.arcade67 || 0;
  const gridBonus189 = externalSources?.gridBonus189 || 0;
  const mineheadBonus11 = externalSources?.mineheadBonus11 || 0;
  const overtunedMulti = computeOvertunedMulti(sushiData);
  const atom14 = externalSources?.atom14 || 0;
  const sailing39 = externalSources?.sailing39 || 0;
  const hasBundleV = externalSources?.hasBundleV ? 1 : 0;
  const gamingSuperBit67 = externalSources?.gamingSuperBit67 || 0;
  const buttonBonus2 = externalSources?.buttonBonus2 || 0;
  const eventShopBonus45 = externalSources?.eventShopBonus45 || 0;

  const surchargeSum =
    upgradeQTY(30, upgLevels, doubled) +
    upgradeQTY(31, upgLevels, doubled) +
    upgradeQTY(32, upgLevels, doubled) +
    upgradeQTY(33, upgLevels, doubled) +
    upgradeQTY(34, upgLevels, doubled) +
    100 * gamingSuperBit67;

  return (
    (1 + arcade67 / 100) *
    (1 + eventShopBonus45) *
    1.1 ** uniqueSushi *
    (1 + Math.min(1, hasBundleV)) *
    (1 + surchargeSum / 100) *
    (1 + (knowledgeTotals?.[0] || 0) / 100) *
    (1 + buttonBonus2 / 100) *
    (1 + gridBonus189 / 100) *
    (1 + upgradeQTY(40, upgLevels, doubled) / 100) *
    Math.max(1, Math.min(1.25, 1 + mineheadBonus11 / 100)) *
    (1 +
      (upgradeQTY(41, upgLevels, doubled) +
        upgradeQTY(43, upgLevels, doubled)) /
        100) *
    (1 + overtunedMulti / 100) *
    (1 + atom14 / 100) *
    (1 + (100 * sailing39) / 100)
  );
}

// Returns total bucks generated per hour across all active slots (sushi.js:282-289).
// uniqueSushi is the scalar count from computeUniqueSushi(), not an array.
export function totalBucksPerHr(
  sushiData: unknown,
  upgLevels: readonly number[],
  doubled: readonly number[],
  uniqueSushi: number,
  knowledgeTotals: readonly number[],
  externalSources: ExternalSources
): number {
  const multi = computeCurrencyMulti(
    upgLevels,
    doubled,
    sushiData,
    uniqueSushi,
    knowledgeTotals,
    externalSources
  );
  let total = 0;
  for (let s = 0; s < MAX_SLOTS; s++) {
    total += currencyPerSlot(s, sushiData, multi, knowledgeTotals);
  }
  return total;
}

// Returns the one-level upgrade cost for the given slot.
// Mirrors the game's sushi-station logic: rogDiscount = max(rogBonusQTY(26), rogBonusQTY(44)).
export function upgCost(
  slot: number,
  upgLevels: readonly number[],
  doubled: readonly number[],
  knowledgeTotals: readonly number[],
  uniqueSushi: number
): number {
  const upgIdx = SLOT_TO_UPG[slot];
  const upg = SUSHI_UPG[upgIdx as number];
  if (!upg) {
    return Number.POSITIVE_INFINITY;
  }
  const costDN = upg[4] === 0 ? 1 : Math.max(0.1, upg[4]);
  const t = slot;
  const wholesaleReduction = 1 / (1 + upgradeQTY(36, upgLevels, doubled) / 100);
  const rogCheaper = Math.max(
    0.1,
    1 -
      Math.max(rogBonusQTY(26, uniqueSushi), rogBonusQTY(44, uniqueSushi)) / 100
  );
  const knowledgeCheaper = 1 / (1 + (knowledgeTotals?.[6] || 0) / 100);
  const costBase = upg[2];
  const currentLv = Number(upgLevels[upgIdx as number]) || 0;
  return (
    costDN *
    (5 + t + Math.max(0, t - 1) ** 2) *
    (1.5 + Math.max(0, t - 3) / 16) ** Math.max(0, t - 4) *
    1.3 ** Math.max(0, t - 20) *
    wholesaleReduction *
    rogCheaper *
    knowledgeCheaper *
    costBase ** currentLv
  );
}

// ---------------------------------------------------------------------------
// Fuel metric chain (Task 6)
// ---------------------------------------------------------------------------

// Sums (tier + 1) * fireplaceEffBase across all slots whose column fireplace type is 0 (orange/red).
// fireplaceEffBase is precomputed by the caller (sushi.js:197-207).
// Defensive reads per open issue #3.
export function computeOrangeFireSum(
  sushiData: unknown,
  fireplaceEffBase: number
): number {
  const sd = sushiData as { 0?: unknown; 3?: unknown } | null | undefined;
  let sum = 0;
  for (let s = 0; s < MAX_SLOTS; s++) {
    const tier = Number((sd?.[0] as unknown[] | undefined)?.[s]);
    const fireRaw = (sd?.[3] as unknown[] | undefined)?.[s % 15];
    if (
      tier >= 0 &&
      fireRaw !== undefined &&
      fireRaw !== null &&
      Number(fireRaw) === 0
    ) {
      sum += (tier + 1) * fireplaceEffBase;
    }
  }
  return sum;
}

// Returns fuel generated per hour accounting for upgrades, knowledge, orange-fireplace bonus,
// and bundle multiplier (sushi.js:154-172).
// Calls knowledgeBonusSpecific for tiers 27, 36, 45 -- tiers 36/45 return 0 per open issue #7.
export function fuelGenPerHr(
  upgLevels: readonly number[],
  doubled: readonly number[],
  sushiData: unknown,
  knowledgeTotals: readonly number[],
  orangeFireSum: number,
  hasBundleV: boolean
): number {
  const bundleMult = 1 + Math.min(1, hasBundleV ? 1 : 0);
  const upgFuel =
    upgradeQTY(8, upgLevels, doubled) +
    upgradeQTY(9, upgLevels, doubled) +
    upgradeQTY(10, upgLevels, doubled) +
    upgradeQTY(11, upgLevels, doubled) +
    upgradeQTY(12, upgLevels, doubled);
  const knowledgeFuel = knowledgeTotals?.[4] || 0;
  const knowledgeSpec27 = knowledgeBonusSpecific(27, sushiData);
  const knowledgeSpec36 = knowledgeBonusSpecific(36, sushiData);
  const knowledgeSpec45 = knowledgeBonusSpecific(45, sushiData);
  const fbMulti9 = 1 + (Number(upgLevels[9]) || 0) / 100;
  const fbMulti10 = 1 + (Number(upgLevels[10]) || 0) / 100;
  const fbMulti11 = 1 + (Number(upgLevels[11]) || 0) / 100;
  const fbMulti12 = 1 + (Number(upgLevels[12]) || 0) / 100;
  return (
    50 *
    bundleMult *
    (1 + upgFuel / 100) *
    (1 + orangeFireSum / 100) *
    (1 + knowledgeFuel / 100) *
    (1 + knowledgeSpec27 / 100) *
    (1 + knowledgeSpec36 / 100) *
    (1 + knowledgeSpec45 / 100) *
    fbMulti9 *
    fbMulti10 *
    fbMulti11 *
    fbMulti12
  );
}

// Returns maximum fuel capacity from upgrades, knowledge category 3, and bundle multiplier (sushi.js:177-189).
export function fuelCapacity(
  upgLevels: readonly number[],
  doubled: readonly number[],
  knowledgeTotals: readonly number[],
  hasBundleV: boolean
): number {
  const bundleMult = 1 + Math.min(1, hasBundleV ? 1 : 0);
  const upgCap =
    upgradeQTY(1, upgLevels, doubled) +
    upgradeQTY(2, upgLevels, doubled) +
    upgradeQTY(3, upgLevels, doubled) +
    upgradeQTY(4, upgLevels, doubled) +
    upgradeQTY(5, upgLevels, doubled);
  const knowledgeCap = knowledgeTotals?.[3] || 0;
  const capMulti2 = 1 + (Number(upgLevels[2]) || 0) / 100;
  const capMulti3 = 1 + (Number(upgLevels[3]) || 0) / 100;
  const capMulti4 = 1 + (Number(upgLevels[4]) || 0) / 100;
  const capMulti5 = 1 + (Number(upgLevels[5]) || 0) / 100;
  return (
    (200 + knowledgeCap) *
    bundleMult *
    (1 + upgCap / 100) *
    capMulti2 *
    capMulti3 *
    capMulti4 *
    capMulti5
  );
}

// ---------------------------------------------------------------------------
// Knowledge EXP (#245, game code)
// ---------------------------------------------------------------------------

/**
 * The Sushi upgrade ids (`Sushi[2][id]`) the code reads by name: their one
 * home. @see docs/game-data/sushi-station.md
 */
export const SUSHI_UPGRADE = {
  superiorSushiSkillz: 6,
  qualityFreshness: 7,
  searedKnowledge: 13,
  salt: 17,
  pepper: 18,
  saffron: 19,
  shakeNBake: 20,
  copperFirelighter: 24,
  potassiumFirelighter: 25,
  lithiumFirelighter: 26,
  bariumFirelighter: 27,
  overtunedFuel: 28,
  heatOfTheEastWind: 29,
  secondDegreeSearing: 37,
  thirdDegreeSearing: 38,
  comboMeter: 39,
  movementMittens: 42,
  tierVision: 43,
} as const;

/** Whether upgrade `id` is owned: level 1 or more. */
export const upgradeOwned = (levels: readonly number[], id: number): boolean =>
  (Number(levels[id]) || 0) >= 1;

/** Fire code of Lithium (pink) in `Sushi[3]`. */
const LITHIUM_FIRE = 3;

// EXP the next Knowledge level of a Tier at `level` costs (`KnowledgeXP_req`).
// The same curve for every Tier.
export function knowledgeXpReq(level: number): number {
  return (3 + level + level ** 1.5) * 1.5 ** Math.max(0, level - 2);
}

// Levels a Tier gains when the BONUS tab is open: the game takes one level's
// cost from the banked EXP per pass while it covers the next level.
export function pendingKnowledgeLevels(exp: number, level: number): number {
  let left = exp;
  let lv = level;
  while (left >= knowledgeXpReq(lv)) {
    left -= knowledgeXpReq(lv);
    lv++;
  }
  return lv - level;
}

// EXP multi of a position (`KnowledgeXP_multi`): 3rd Degree Searing, Lithium
// (`FireplaceEffect(3)` = 100 x Fire effect base percent) and Knowledge EXP.
function knowledgeExpMulti(
  upgLevels: readonly number[],
  doubled: readonly number[],
  knowledgeTotals: readonly number[],
  lithiumColumn: boolean,
  fireEffectBase: number
): number {
  return (
    (1 +
      upgradeQTY(SUSHI_UPGRADE.thirdDegreeSearing, upgLevels, doubled) / 100) *
    (1 + (lithiumColumn ? fireEffectBase : 0)) *
    (1 + (knowledgeTotals?.[1] || 0) / 100)
  );
}

// EXP one Creation (a Cook, a Merge target, a Wind or Salt lift) gives its
// Tier: `(1 + Q37/10) * KnowledgeXP_multi`, nothing before Seared Knowledge.
export function knowledgeExpPerCreation(
  upgLevels: readonly number[],
  doubled: readonly number[],
  knowledgeTotals: readonly number[],
  lithiumColumn: boolean,
  fireEffectBase: number
): number {
  if (!upgradeOwned(upgLevels, SUSHI_UPGRADE.searedKnowledge)) {
    return 0;
  }
  return (
    (1 +
      upgradeQTY(SUSHI_UPGRADE.secondDegreeSearing, upgLevels, doubled) / 10) *
    knowledgeExpMulti(
      upgLevels,
      doubled,
      knowledgeTotals,
      lithiumColumn,
      fireEffectBase
    )
  );
}

// EXP per 0-based Tier the daily reset gives from Plates: a Cold Plate gives
// `0.2 * slotEffectBase * multi` to every Tier below its sushi, a Milktoast
// Plate `1 * slotEffectBase * multi` to its own. No Seared Knowledge needed.
export function dailyPlateExp(
  sushiData: unknown,
  upgLevels: readonly number[],
  doubled: readonly number[],
  knowledgeTotals: readonly number[],
  fireEffectBase: number
): number[] {
  const sd = sushiData as { 0?: unknown; 1?: unknown; 3?: unknown } | null;
  const tiers = (sd?.[0] as unknown[] | undefined) ?? [];
  const plates = (sd?.[1] as unknown[] | undefined) ?? [];
  const fires = (sd?.[3] as unknown[] | undefined) ?? [];
  const slotBase = slotEffectBase(knowledgeTotals);
  const exp = Array.from({ length: KNOWLEDGE_TIERS }, () => 0);
  for (let s = 0; s < MAX_SLOTS; s++) {
    const tier = Number(tiers[s] ?? -1);
    const plate = Number(plates[s] ?? -1);
    if (!(tier >= 0) || (plate !== 2 && plate !== 3)) {
      continue;
    }
    const lithium = Number(fires[s % 15] ?? -1) === LITHIUM_FIRE;
    const each =
      slotBase *
      knowledgeExpMulti(
        upgLevels,
        doubled,
        knowledgeTotals,
        lithium,
        fireEffectBase
      );
    if (plate === 3) {
      exp[tier] = (exp[tier] ?? 0) + each;
    } else {
      for (let t = 0; t < Math.min(tier, KNOWLEDGE_TIERS); t++) {
        exp[t] = (exp[t] ?? 0) + 0.2 * each;
      }
    }
  }
  return exp;
}
