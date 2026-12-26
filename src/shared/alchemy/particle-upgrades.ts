/**
 * Which Bubbles the day's Particle upgrades go to. All of them are used when
 * they can be: a dear Bubble gives way when what is left after it would no
 * longer pay for the rest of the day's.
 * @see docs/game-data/alchemy.md#particle-upgrades
 */
import type { AlchemyData, BubbleDiscounts, Range } from "@/types/alchemy";
import {
  type BubbleLevels,
  type BubbleOrder,
  type BubbleWishes,
  bubbleOrder,
  flatLevels,
  hasHighestValue,
  levelsGivenAt,
} from "./bubble-order";
import type { Bubble } from "./bubbles";
import {
  canTakeParticles,
  liquidCosts,
  materialCostRange,
  PARTICLE_COST,
  particlePrice,
} from "./formulas";

/** What the Particle upgrades are planned from; null is unknown. */
export type ParticleStock = {
  levels: BubbleLevels;
  /** The percent Laaarrrryyyy gives. */
  extraLevels: Range;
  discounts: BubbleDiscounts;
  upgradesLeft: number | null;
  particles: number | null;
  /** The four liquids; 0 for one that is locked. */
  liquids: readonly (number | null)[];
};

export type ParticleUpgrade = {
  bubble: Bubble;
  /** Before it. Not whole after an upgrade of the same plan: each counts with
   *  the levels it gives on average. */
  level: number;
  /** At the most, by what the Save proves of the discounts. */
  particles: number;
  liquids: { liquid: number; amount: number }[];
};

/** Why a Particle upgrade cannot be used. "unknown" when the Save does not
 *  prove it. */
export type ParticlesBlockedBy =
  | "tooFewParticles"
  | "tooLittleLiquid"
  | "noOpenBubble"
  | "unknown";

export type ParticlePlan = {
  upgrades: ParticleUpgrade[];
  /** What the day's Particle upgrades leave; null when all are used. */
  unused: {
    count: number;
    because: ParticlesBlockedBy;
    /** The liquids an open Bubble of the order cannot be paid with. */
    shortLiquids: number[];
  } | null;
};

export const particleStockOf = (alchemy: AlchemyData): ParticleStock => ({
  levels: flatLevels(alchemy.bubbleLevels),
  extraLevels: alchemy.extraLevels,
  discounts: alchemy.discounts,
  upgradesLeft:
    alchemy.boron === null
      ? null
      : alchemy.boron < 1
        ? 0
        : alchemy.particleUpgradesLeft,
  particles: alchemy.particles,
  liquids: alchemy.liquids.map((liquid) =>
    liquid === "locked" ? 0 : (liquid?.amount ?? null)
  ),
});

// ── One Bubble's price ──────────────────────────────────────────────────────

/** A Particle upgrade's price at a level. `open` is null when the discounts
 *  the Save does not prove decide it. */
export type ParticlePrice = {
  open: boolean | null;
  particles: Range;
  liquids: { liquid: number; amount: number }[];
};

export const particlePriceAt = (
  bubble: Bubble,
  level: number,
  discounts: BubbleDiscounts
): ParticlePrice => {
  const cost = materialCostRange(bubble, level, discounts);
  const particles = {
    least: particlePrice(bubble, Math.max(PARTICLE_COST, cost.least)) ?? 0,
    most: particlePrice(bubble, Math.max(PARTICLE_COST, cost.most)) ?? 0,
  };
  const never = !canTakeParticles(bubble) || cost.most < PARTICLE_COST;
  return {
    open: never ? false : cost.least >= PARTICLE_COST ? true : null,
    particles,
    liquids: liquidCosts(bubble, level),
  };
};

// ── The state between two upgrades ──────────────────────────────────────────

type State = {
  levels: (number | null)[];
  particles: number;
  liquids: number[];
  /** The first upgrade of any Bubble uses up the Bargain Tags held. */
  tagsUsed: boolean;
};

/** A Bubble that may get upgrades, and up to which level. */
type Member = { bubble: Bubble; until: number };

const total = (liquids: ParticlePrice["liquids"]): number =>
  liquids.reduce((sum, { amount }) => sum + amount, 0);

/** The rules on one stock. What is unknown of it counts as none, so a plan
 *  never spends what may not be there. */
const planner = (stock: ParticleStock, wishes: BubbleWishes) => {
  const withoutTags = { ...stock.discounts, tags: 0 };
  const prices = new Map<number, ParticlePrice>();
  /** By the whole level: the game has no other. */
  const priceOf = (bubble: Bubble, state: State): ParticlePrice => {
    const level = Math.floor(state.levels[bubble.flatIndex]!);
    const key = level * 1000 + bubble.flatIndex * 2 + (state.tagsUsed ? 1 : 0);
    let price = prices.get(key);
    if (!price) {
      const discounts = state.tagsUsed ? withoutTags : stock.discounts;
      price = particlePriceAt(bubble, level, discounts);
      prices.set(key, price);
    }
    return price;
  };

  /** An upgrade of Laaarrrryyyy counts for all that come after it. */
  const levelsGiven = ({ levels }: State): number =>
    levelsGivenAt(levels, stock, "particle");

  const order = (state: State): BubbleOrder =>
    bubbleOrder({
      ...wishes,
      levels: state.levels,
      levelsGiven: levelsGiven(state),
    });

  const canPay = (
    { particles, liquids }: ParticlePrice,
    state: State
  ): boolean =>
    particles.most <= state.particles &&
    liquids.every(({ liquid, amount }) => amount <= state.liquids[liquid]!);

  const buy = (
    bubble: Bubble,
    state: State
  ): { bought: ParticleUpgrade; after: State } => {
    const { particles, liquids } = priceOf(bubble, state);
    const level = state.levels[bubble.flatIndex]!;
    const levels = [...state.levels];
    levels[bubble.flatIndex] = level + levelsGiven(state);
    const after: State = {
      levels,
      particles: state.particles - particles.most,
      liquids: [...state.liquids],
      tagsUsed: true,
    };
    for (const { liquid, amount } of liquids) {
      after.liquids[liquid]! -= amount;
    }
    return {
      bought: { bubble, level, particles: particles.most, liquids },
      after,
    };
  };

  /** Up to `count` upgrades, each at the Bubble that is cheapest then. */
  const cheapest = (
    count: number,
    from: State,
    members: readonly Member[],
    first: "particles" | "liquid"
  ): ParticleUpgrade[] => {
    const upgrades: ParticleUpgrade[] = [];
    let state = from;
    while (upgrades.length < count) {
      let best: { bubble: Bubble; particles: number; liquid: number } | null =
        null;
      for (const { bubble, until } of members) {
        if (state.levels[bubble.flatIndex]! >= until) {
          continue;
        }
        const price = priceOf(bubble, state);
        if (!(price.open && canPay(price, state))) {
          continue;
        }
        const particles = price.particles.most;
        const liquid = total(price.liquids);
        const cheaper =
          best === null ||
          (first === "particles"
            ? particles - best.particles || liquid - best.liquid
            : liquid - best.liquid || particles - best.particles) < 0;
        if (cheaper) {
          best = { bubble, particles, liquid };
        }
      }
      if (best === null) {
        break;
      }
      const { bought, after } = buy(best.bubble, state);
      upgrades.push(bought);
      state = after;
    }
    return upgrades;
  };

  /** As many upgrades as can be paid, up to `count`. What is cheap in
   *  particles can be dear in liquid, so both ways are tried. */
  const asManyAsPossible = (
    count: number,
    state: State,
    members: readonly Member[]
  ): ParticleUpgrade[] => {
    const byParticles = cheapest(count, state, members, "particles");
    if (byParticles.length === count) {
      return byParticles;
    }
    const byLiquid = cheapest(count, state, members, "liquid");
    return byLiquid.length > byParticles.length ? byLiquid : byParticles;
  };

  return { priceOf, order, canPay, buy, asManyAsPossible };
};

type Planner = ReturnType<typeof planner>;

const startOf = (stock: ParticleStock): State => ({
  levels: [...stock.levels],
  particles: stock.particles ?? 0,
  liquids: stock.liquids.map((amount) => amount ?? 0),
  tagsUsed: false,
});

const membersOf = ({ order }: BubbleOrder, wishes: BubbleWishes): Member[] =>
  order.map(({ bubble, why }) => ({
    bubble,
    // One without a highest value leaves the order at its last goal.
    until:
      why.kind === "goal" && !hasHighestValue(bubble)
        ? Math.max(
            ...wishes.goals
              .filter(({ flatIndex }) => flatIndex === bubble.flatIndex)
              .map(({ level }) => level)
          )
        : Number.POSITIVE_INFINITY,
  }));

// ── The plan ────────────────────────────────────────────────────────────────

/** Whether a price takes at least as much of everything as one that was
 *  already too dear. */
const asDear = (price: ParticlePrice, refused: ParticlePrice): boolean =>
  price.particles.most >= refused.particles.most &&
  refused.liquids.every(
    ({ liquid, amount }) =>
      (price.liquids.find((one) => one.liquid === liquid)?.amount ?? 0) >=
      amount
  );

/** The first Bubble of the order that can be paid and leaves enough for
 *  `others` more upgrades. null when none does. */
const firstThatLeavesEnough = (
  rules: Planner,
  state: State,
  ordered: BubbleOrder,
  members: readonly Member[],
  others: number
): Bubble | null => {
  const refused: ParticlePrice[] = [];
  for (const { bubble } of ordered.order) {
    const price = rules.priceOf(bubble, state);
    if (
      !(price.open && rules.canPay(price, state)) ||
      refused.some((one) => asDear(price, one))
    ) {
      continue;
    }
    const { after } = rules.buy(bubble, state);
    if (rules.asManyAsPossible(others, after, members).length === others) {
      return bubble;
    }
    refused.push(price);
  }
  return null;
};

/** What stops a Particle upgrade now: null when one can surely be paid. */
const blockedAt = (
  rules: Planner,
  state: State,
  ordered: BubbleOrder,
  stock: ParticleStock
): ParticlesBlockedBy | null => {
  let mayPay = ordered.leftOut.some(
    ({ bubble, why }) =>
      why === "unknownBubble" ||
      (why === "unknownLevel" && bubble !== null && canTakeParticles(bubble))
  );
  let mayBeOpen = false;
  let cheapest: ParticlePrice | null = null;
  const tooFew = ({ particles }: ParticlePrice) =>
    stock.particles !== null && state.particles < particles.least;
  for (const { bubble } of ordered.order) {
    const price = rules.priceOf(bubble, state);
    if (price.open === false) {
      continue;
    }
    if (price.open && rules.canPay(price, state)) {
      return null;
    }
    const tooLittle = price.liquids.some(
      ({ liquid, amount }) =>
        stock.liquids[liquid] !== null && state.liquids[liquid]! < amount
    );
    mayPay ||= !(tooFew(price) || tooLittle);
    if (price.open === null) {
      mayBeOpen = true;
    } else if (
      cheapest === null ||
      price.particles.least < cheapest.particles.least
    ) {
      cheapest = price;
    }
  }
  if (mayPay || (cheapest === null && mayBeOpen)) {
    return "unknown";
  }
  return cheapest === null
    ? "noOpenBubble"
    : tooFew(cheapest)
      ? "tooFewParticles"
      : "tooLittleLiquid";
};

const shortLiquids = (
  rules: Planner,
  state: State,
  { order }: BubbleOrder,
  stock: ParticleStock
): number[] => {
  const short = order.flatMap(({ bubble }) => {
    const { open, liquids } = rules.priceOf(bubble, state);
    return open
      ? liquids
          .filter(
            ({ liquid, amount }) =>
              stock.liquids[liquid] !== null && state.liquids[liquid]! < amount
          )
          .map(({ liquid }) => liquid)
      : [];
  });
  return [...new Set(short)].sort((a, b) => a - b);
};

/**
 * The day's Particle upgrades down the Bubble order, worked out again after
 * each. null when the Save does not say how many are left.
 *
 * Heavy when something is short: it belongs off the view's and the main thread
 * (ADR 0014). An upgrade of a Bubble that makes others cheaper changes no price
 * of the plan; a Script plans again from what it reads.
 */
export const planParticleUpgrades = (
  stock: ParticleStock,
  wishes: BubbleWishes
): ParticlePlan | null => {
  if (stock.upgradesLeft === null) {
    return null;
  }
  const rules = planner(stock, wishes);
  const upgrades: ParticleUpgrade[] = [];
  let state = startOf(stock);
  const take = (bubble: Bubble) => {
    const { bought, after } = rules.buy(bubble, state);
    upgrades.push(bought);
    state = after;
  };
  while (upgrades.length < stock.upgradesLeft) {
    const left = stock.upgradesLeft - upgrades.length;
    const ordered = rules.order(state);
    const members = membersOf(ordered, wishes);
    const next = firstThatLeavesEnough(
      rules,
      state,
      ordered,
      members,
      left - 1
    );
    if (next === null) {
      // Not all can be used: as many as possible, the cheapest first.
      for (const { bubble } of rules.asManyAsPossible(left, state, members)) {
        take(bubble);
      }
      break;
    }
    take(next);
  }
  const count = stock.upgradesLeft - upgrades.length;
  const ordered = rules.order(state);
  return {
    upgrades,
    unused:
      count === 0
        ? null
        : {
            count,
            because: blockedAt(rules, state, ordered, stock) ?? "unknown",
            shortLiquids: shortLiquids(rules, state, ordered, stock),
          },
  };
};

/** Why not one of the Particle upgrades left can be used. null when one can,
 *  or when none are left. */
export const particlesBlockedBy = (
  stock: ParticleStock,
  wishes: BubbleWishes
): ParticlesBlockedBy | null => {
  if (stock.upgradesLeft === null) {
    return "unknown";
  }
  if (stock.upgradesLeft === 0) {
    return null;
  }
  const rules = planner(stock, wishes);
  const state = startOf(stock);
  return blockedAt(rules, state, rules.order(state), stock);
};

const NO_END = Array.from({ length: 4 }, () => Number.POSITIVE_INFINITY);

/** Boron's and the achievement's, doubled: no account has more a day. */
const mostUpgradesADay = (boron: number): number => 2 * (2 * boron + 10);

/**
 * How much of each liquid a whole day of Particle upgrades takes, for the jobs
 * that must leave it. `aDay` is null when the Save does not prove it: the most
 * it can be then counts. null when it cannot be told.
 */
export const dayOfParticleLiquids = (
  stock: ParticleStock,
  wishes: BubbleWishes,
  { aDay, boron }: { aDay: number | null; boron: number | null }
): number[] | null => {
  const upgradesLeft =
    aDay ?? (boron === null ? null : mostUpgradesADay(boron));
  const plan = planParticleUpgrades(
    {
      ...stock,
      upgradesLeft: boron !== null && boron < 1 ? 0 : upgradesLeft,
      particles: stock.particles ?? Number.POSITIVE_INFINITY,
      liquids: NO_END,
    },
    wishes
  );
  if (plan === null || plan.unused?.because === "unknown") {
    return null;
  }
  const taken = NO_END.map(() => 0);
  for (const { liquids } of plan.upgrades) {
    for (const { liquid, amount } of liquids) {
      taken[liquid]! += amount;
    }
  }
  return taken;
};
