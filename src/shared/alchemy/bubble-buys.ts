/**
 * Which normal Bubble upgrades, those paid with materials, may be bought:
 * only at the full 90% off, and only when that makes it less than 100M. One
 * whose price Bargain Tags do not lower is bought without them.
 * @see docs/adr/0100-alchemy-auto-spends-by-itself-and-buys-normal-upgrades-only-at-90-off.md
 */
import type { AlchemyData, BubbleDiscounts, Range } from "@/types/alchemy";
import {
  type BubbleLevels,
  type BubbleWishes,
  bubbleOrder,
  DEFAULT_BUBBLE_WISHES,
  flatLevels,
  hasHighestValue,
  levelsGivenAt,
  type OrderedBubble,
} from "./bubble-order";
import type { Bubble } from "./bubbles";
import {
  bonusValue,
  canTakeParticles,
  FULL_SET_OF_TAGS,
  liquidCosts,
  materialCostRange,
  PARTICLE_COST,
  tagsPrice,
} from "./formulas";
import { dayOfParticleLiquids, particleStockOf } from "./particle-upgrades";

/** What normal upgrades are planned from; null is unknown. */
export type MaterialStock = {
  levels: BubbleLevels;
  /** The percent Laaarrrryyyy gives. */
  extraLevels: Range;
  /** With the Bargain Tags held. */
  discounts: BubbleDiscounts;
  tagsBoughtToday: number | null;
  liquids: readonly (number | "locked" | null)[];
  storage: AlchemyData["storage"];
  uncountedStacks: readonly string[] | null;
  /** Of Refinery salts 1 to 6, what the dearest next Building level takes. */
  buildingSalts: readonly (number | null)[];
  /** What the next day's Particle upgrades take of each liquid. */
  particleLiquids: readonly number[] | null;
};

/** The player's settings. None of them lifts the 90% or the 100M. */
export type BuyWishes = BubbleWishes & {
  /** The most one upgrade takes of what is held of its material, in percent. */
  mostOfHeld: number;
  /** The percent of its highest value a Bubble is bought to, goals aside. */
  stopAt: number;
  /** What the player keeps of a material, by the game's own item name. */
  keep: Readonly<Record<string, number>>;
};

export const DEFAULT_BUY_WISHES: BuyWishes = {
  ...DEFAULT_BUBBLE_WISHES,
  mostOfHeld: 10,
  stopAt: 90,
  keep: {},
};

export type MaterialUpgrade = {
  bubble: Bubble;
  /** Before it. Not whole after an upgrade of the same plan. */
  level: number;
  /** Bargain Tags to buy right before it. */
  tags: number;
  /** What they take of liquid 2, and as much of liquid 3. */
  tagsPrice: number;
  /** Why no set of tags is needed for it. null when one is. */
  noTags: "lowerNothing" | null;
  /** At the most, by what the Save proves of the discounts. */
  material: { item: string; amount: number } | null;
  liquids: { liquid: number; amount: number }[];
};

export type NotBought =
  /** Close enough to its highest value. */
  | "highEnough"
  /** 100M or more even at 90% off: it gets Particle upgrades only. */
  | "particlesOnly"
  /** The same, and it can never take a Particle upgrade. */
  | "tooDearForGood"
  | "tooLittleMaterial"
  /** It would take more than the wished share of what is held. */
  | "tooMuchOfHeld"
  /** Storage must be opened once, or the game never counts the stack. */
  | "stackNotCounted"
  | "tooLittleLiquid"
  /** The rest would not cover the next day's Particle upgrades. */
  | "liquidForParticles"
  /** The Save does not prove it. */
  | "unknown";

export type BuyPlan = {
  upgrades: MaterialUpgrade[];
  /** What stops the whole job after them. null when only the Bubbles do. */
  stopped: "noLiquid3" | "liquidForParticles" | "unknown" | null;
  /** The Bubbles of the order, and why none of them comes next. Empty without
   *  liquid 3. */
  notBought: { bubble: Bubble; why: NotBought }[];
};

/** `particleUpgradesADay` is null when the Save does not prove it. Works out a
 *  day's plan, so it belongs in a worker (ADR 0014). */
export const materialStockOf = (
  alchemy: AlchemyData,
  particleUpgradesADay: number | null,
  wishes: BubbleWishes
): MaterialStock => ({
  levels: flatLevels(alchemy.bubbleLevels),
  extraLevels: alchemy.extraLevels,
  discounts: alchemy.discounts,
  tagsBoughtToday: alchemy.tagsBoughtToday,
  liquids: alchemy.liquids.map((liquid) =>
    liquid === "locked" ? liquid : (liquid?.amount ?? null)
  ),
  storage: alchemy.storage,
  uncountedStacks: alchemy.uncountedStacks,
  buildingSalts: alchemy.buildingSalts,
  particleLiquids: dayOfParticleLiquids(particleStockOf(alchemy), wishes, {
    aDay: particleUpgradesADay,
    boron: alchemy.boron,
  }),
});

/** Liquids 2 and 3, which pay for Bargain Tags. */
const TAG_LIQUIDS = [1, 2];
/** The game counts a stack from here on. */
const COUNTED_FROM = 1e7;

const valueShare = (bubble: Bubble, level: number): number =>
  bonusValue(bubble, level) / bonusValue(bubble, Number.MAX_SAFE_INTEGER);

const salt = (item: string): number | null => {
  const [, number] = /^Refinery([1-6])$/.exec(item) ?? [];
  return number === undefined ? null : Number(number) - 1;
};

/** What must stay of a material; null when the Save does not say. */
const keptOf = (
  item: string,
  { buildingSalts }: MaterialStock,
  { keep }: BuyWishes
): number | null => {
  const wished = keep[item] ?? 0;
  const place = salt(item);
  if (place === null) {
    return wished;
  }
  const forBuildings = buildingSalts[place] ?? null;
  return forBuildings === null ? null : Math.max(wished, forBuildings);
};

/** Why `amount` of an item may not be taken; null when it may. */
const materialStops = (
  item: string,
  amount: number,
  stock: MaterialStock,
  wishes: BuyWishes
): NotBought | null => {
  const held = stock.storage === null ? null : stock.storage[item];
  const kept = keptOf(item, stock, wishes);
  if (held === null || kept === null) {
    return "unknown";
  }
  // The chest does not hold it.
  if (held === undefined || held - kept < amount) {
    return "tooLittleMaterial";
  }
  if (held >= COUNTED_FROM) {
    if (stock.uncountedStacks === null) {
      return "unknown";
    }
    if (stock.uncountedStacks.includes(item)) {
      return "stackNotCounted";
    }
  }
  return amount > (held * wishes.mostOfHeld) / 100 ? "tooMuchOfHeld" : null;
};

/** Why liquids may not be taken; null when they may. */
const liquidStops = (
  taken: readonly number[],
  { liquids, particleLiquids }: MaterialStock
): "tooLittleLiquid" | "liquidForParticles" | "unknown" | null => {
  let stops: "liquidForParticles" | "unknown" | null = null;
  for (const [liquid, amount] of taken.entries()) {
    const held = liquids[liquid] ?? null;
    if (amount === 0) {
      continue;
    }
    if (held === null) {
      stops = "unknown";
    } else if (held === "locked" || held < amount) {
      return "tooLittleLiquid";
    } else if (TAG_LIQUIDS.includes(liquid)) {
      if (particleLiquids === null) {
        stops = "unknown";
      } else if (held - amount < particleLiquids[liquid]!) {
        stops ??= "liquidForParticles";
      }
    }
  }
  return stops;
};

/** The set of tags for one upgrade: those held count. null when the Save does
 *  not say how many are held, or were bought today. */
const tagSetOf = ({
  discounts,
  tagsBoughtToday,
}: MaterialStock): { tags: number; price: number } | null => {
  if (discounts.tags === null || tagsBoughtToday === null) {
    return null;
  }
  const tags = Math.max(0, FULL_SET_OF_TAGS - discounts.tags);
  return { tags, price: tagsPrice(tags, tagsBoughtToday) };
};

/** `set` is null when the price of the tags is not known. */
const upgradeOf = (
  bubble: Bubble,
  level: number,
  { discounts }: MaterialStock,
  tagSet: { tags: number; price: number } | null
): {
  upgrade: MaterialUpgrade;
  cost: Range;
  taken: number[];
  tagsUnknown: boolean;
} => {
  const whole = Math.floor(level);
  const costWith = (tags: number) =>
    materialCostRange(bubble, whole, { ...discounts, tags });
  const cost = costWith(Math.max(FULL_SET_OF_TAGS, discounts.tags ?? 0));
  const full = costWith(0);
  // Paid in liquids only, or at the least a material can cost.
  const lowerNothing = full.least === cost.least && full.most === cost.most;
  const set = lowerNothing ? null : tagSet;
  const liquids = liquidCosts(bubble, whole);
  const forTags = set?.price ?? 0;
  const taken = [0, forTags, forTags, 0];
  for (const { liquid, amount } of liquids) {
    taken[liquid]! += amount;
  }
  return {
    upgrade: {
      bubble,
      level,
      tags: set?.tags ?? 0,
      tagsPrice: forTags,
      noTags: lowerNothing ? "lowerNothing" : null,
      material: bubble.material && {
        item: bubble.material.item,
        amount: cost.most,
      },
      liquids,
    },
    cost,
    taken,
    tagsUnknown: !lowerNothing && tagSet === null,
  };
};

const whyNot = (
  { bubble, level, why }: OrderedBubble,
  { upgrade, cost, taken, tagsUnknown }: ReturnType<typeof upgradeOf>,
  stock: MaterialStock,
  wishes: BuyWishes
): NotBought | null => {
  if (
    why.kind !== "goal" &&
    hasHighestValue(bubble) &&
    valueShare(bubble, level) >= wishes.stopAt / 100
  ) {
    return "highEnough";
  }
  // The limit of 1e9 comes after the discount, so it hides no price here.
  if (cost.least >= PARTICLE_COST) {
    return canTakeParticles(bubble) ? "particlesOnly" : "tooDearForGood";
  }
  if (cost.most >= PARTICLE_COST || tagsUnknown) {
    return "unknown";
  }
  const { material } = upgrade;
  return (
    (material &&
      materialStops(material.item, material.amount, stock, wishes)) ??
    liquidStops(taken, stock)
  );
};

const after = (
  stock: MaterialStock,
  { bubble, level, tags, material }: MaterialUpgrade,
  taken: readonly number[],
  given: number
): MaterialStock => {
  const levels = [...stock.levels];
  levels[bubble.flatIndex] = level + given;
  return {
    ...stock,
    levels,
    // Any upgrade uses up all the tags held.
    discounts: { ...stock.discounts, tags: 0 },
    tagsBoughtToday:
      stock.tagsBoughtToday === null ? null : stock.tagsBoughtToday + tags,
    liquids: stock.liquids.map((held, i) =>
      typeof held === "number" ? held - taken[i]! : held
    ),
    storage: material
      ? {
          ...stock.storage,
          [material.item]: stock.storage![material.item]! - material.amount,
        }
      : stock.storage,
  };
};

/** What keeps every Bubble that needs Bargain Tags from being bought. */
const jobStops = (
  stock: MaterialStock,
  set: { price: number } | null
): BuyPlan["stopped"] => {
  if (set === null) {
    return "unknown";
  }
  const stops = liquidStops([0, set.price, set.price, 0], stock);
  return stops === "tooLittleLiquid" ? "liquidForParticles" : stops;
};

/**
 * The normal upgrades that may be bought now, down the Bubble order, worked
 * out again after each. Each needs its Bargain Tags bought right before it, and
 * the day's Particle upgrades made before the first. None without liquid 3.
 */
export const planMaterialUpgrades = (
  start: MaterialStock,
  wishes: BuyWishes
): BuyPlan => {
  const upgrades: MaterialUpgrade[] = [];
  let stock = start;
  if (stock.liquids[2] === "locked") {
    return { upgrades, stopped: "noLiquid3", notBought: [] };
  }
  for (;;) {
    const set = tagSetOf(stock);
    const levelsGiven = levelsGivenAt(stock.levels, start, "normal");
    const { order } = bubbleOrder({
      ...wishes,
      levels: stock.levels,
      levelsGiven,
    });
    const notBought: BuyPlan["notBought"] = [];
    let next: MaterialStock | null = null;
    for (const ordered of order) {
      const priced = upgradeOf(ordered.bubble, ordered.level, stock, set);
      const why = whyNot(ordered, priced, stock, wishes);
      if (why === null) {
        upgrades.push(priced.upgrade);
        next = after(stock, priced.upgrade, priced.taken, levelsGiven);
        break;
      }
      notBought.push({ bubble: ordered.bubble, why });
    }
    if (next === null) {
      return { upgrades, stopped: jobStops(stock, set), notBought };
    }
    stock = next;
  }
};
