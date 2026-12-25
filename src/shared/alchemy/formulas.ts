/**
 * What a Bubble or Vial gives at a level, and what its next level costs, as
 * the game works it out. A number the Save does not prove is a `Range`.
 * @see docs/game-data/alchemy.md#what-an-upgrade-costs
 */
import {
  type BubbleDiscounts,
  CAULDRON_ORDER,
  type Range,
} from "@/types/alchemy";
import type { Bubble, Curve } from "./bubbles";

// ── What a level gives ──────────────────────────────────────────────────────

/** Up to here an `addDecay` bonus rises by `x1` a level. */
const STRAIGHT_TO = 50_000;

/** A bonus at a level, before anything multiplies it. */
export const bonusValue = (
  { curve, x1, x2 }: { curve: Curve; x1: number; x2: number },
  level: number
): number => {
  switch (curve) {
    case "add":
      return x1 * level;
    case "bigBase":
      return x1 + x2 * level;
    case "decay":
      return share(level, x2) * x1;
    case "decayMulti":
      return 1 + share(level, x2) * x1;
    case "addDecay": {
      const past = Math.max(0, level - STRAIGHT_TO);
      return (
        x1 *
        (Math.min(level, STRAIGHT_TO) +
          (STRAIGHT_TO * past) / (past + 3 * STRAIGHT_TO))
      );
    }
    default:
      return curve satisfies never;
  }
};

const share = (level: number, x2: number): number =>
  level === 0 ? 0 : level / (level + x2);

const PRISMA_BASE = 2;
export const PRISMA_HIGHEST = 5;

/** What a Prisma bubble's whole bonus is multiplied by. */
export const prismaMultiplier = (percent: number): number =>
  Math.min(PRISMA_HIGHEST, PRISMA_BASE + percent / 100);

// ── What an upgrade costs ───────────────────────────────────────────────────

export const HIGHEST_COST = 1e9;

/** The place of the Bubble paid in Bits, in every cauldron. */
const isPaidInBits = (bubble: Bubble): boolean =>
  bubble.material?.item === "Bits";

const costGrowth = (indexInCauldron: number, level: number): number =>
  indexInCauldron < 15
    ? 1.35 - (0.3 * level) / (50 + level)
    : 1.37 - (0.28 * level) / (60 + level);

/** The parts of the discount, each known. */
export type KnownDiscounts = {
  bargain: number;
  costBoost: number;
  /** Barley Brew and Undeveloped Costs together. */
  allBubbles: number;
  tags: number;
  achievement: boolean;
};

/** What Bargain Tags and the achievement leave of a price. */
const leftForBits = ({
  tags,
  achievement,
}: Pick<KnownDiscounts, "tags" | "achievement">): number =>
  Math.max(0.1, 0.75 ** tags) * (achievement ? 0.9 : 1);

/** How many of its material the level after `level` takes. */
export const materialCost = (
  bubble: Bubble,
  level: number,
  discounts: KnownDiscounts
): number => {
  if (bubble.material === null) {
    return 0;
  }
  const { base } = bubble.material;
  if (isPaidInBits(bubble)) {
    return Math.max(1, Math.round(base * 2 ** level * leftForBits(discounts)));
  }
  const { bargain, costBoost, allBubbles } = discounts;
  const cost =
    base *
    costGrowth(bubble.indexInCauldron, level) ** level *
    Math.max(0.05, 1 - bargain / 100) *
    Math.max(0.1, 1 - costBoost / 100) *
    Math.max(0.05, 1 - allBubbles / 100) *
    leftForBits(discounts);
  return Math.round(Math.min(HIGHEST_COST, Math.max(1, cost)));
};

/** `materialCost` by what the Save proves of the discounts. */
export const materialCostRange = (
  bubble: Bubble,
  level: number,
  discounts: BubbleDiscounts
): Range => {
  const cauldron = CAULDRON_ORDER.indexOf(bubble.cauldron);
  const cost = (end: keyof Range) =>
    materialCost(bubble, level, {
      bargain: discounts.bargain[cauldron]![end],
      costBoost: discounts.costBoost[cauldron]![end],
      allBubbles: discounts.barleyBrew[end] + discounts.undevelopedCosts[end],
      tags: discounts.tags ?? (end === "most" ? Number.POSITIVE_INFINITY : 0),
      achievement: discounts.achievement ?? end === "most",
    });
  return { least: cost("most"), most: cost("least") };
};

/** How much of each of its liquids the level after `level` takes, by a normal
 *  upgrade and by a Particle upgrade alike. No discount touches it. */
export const liquidCosts = (
  bubble: Bubble,
  level: number
): { liquid: number; amount: number }[] =>
  bubble.liquids.map(({ liquid, base }) => ({
    liquid,
    amount: base + Math.floor(level / 20),
  }));

/** The percent a cauldron's Cost Boost takes off. */
export const costBoostPercent = (level: number): number =>
  Math.round(10 * bonusValue({ curve: "decay", x1: 90, x2: 100 }, level)) / 10;

/** Each Bargain Tag takes 25% off what the one before left; eight make the
 *  full 90%, as the game shows it. */
export const FULL_SET_OF_TAGS = 8;

/** What the next `count` Bargain Tags take of liquid 2, and as much of liquid
 *  3, by the number bought since the daily reset. */
export const tagsPrice = (count: number, boughtToday: number): number => {
  let sum = 0;
  for (let i = 0; i < count; i++) {
    sum += Math.round(1.19 ** (boughtToday + i));
  }
  return sum;
};

// ── Particle upgrades ───────────────────────────────────────────────────────

/** From this cost on a Bubble takes Particle upgrades. */
export const PARTICLE_COST = 1e8;

/** Whether a Bubble ever takes a Particle upgrade, whatever it costs. */
export const canTakeParticles = ({ material }: Bubble): boolean =>
  material !== null &&
  material.item !== "Bits" &&
  !material.item.startsWith("W6item");

/** The particles of one Particle upgrade at a cost of its material. null when
 *  the Bubble takes none at that cost. */
export const particlePrice = (bubble: Bubble, cost: number): number | null => {
  if (!canTakeParticles(bubble) || cost < PARTICLE_COST) {
    return null;
  }
  const i = bubble.indexInCauldron;
  return Math.floor((cost / HIGHEST_COST) * (i + 1) * 1.04 ** i * 100);
};

/** The levels one upgrade gives: `sure`, and with `chance` `lucky` instead.
 *  `percent` is the bonus of the Bubble Laaarrrryyyy. */
export const levelsOfUpgrade = (
  percent: number,
  kind: "normal" | "particle"
): { sure: number; lucky: number; chance: number } => {
  const hundreds = percent / 100;
  const rest = percent - 100 * Math.floor(hundreds);
  return {
    sure:
      kind === "normal"
        ? Math.max(1, Math.ceil(hundreds))
        : 1 + Math.floor(hundreds),
    lucky: 1 + Math.ceil(hundreds),
    // The game rolls a whole number from 1 to 100, which must be under the rest.
    chance: Math.max(0, Math.ceil(rest) - 1) / 100,
  };
};

// ── Vials ───────────────────────────────────────────────────────────────────

export const HIGHEST_VIAL = 13;

/** By the level a Vial is at; level 0 is found with its item, not paid. */
const VIAL_MATERIAL = [
  0, 100, 1000, 2500, 10_000, 50_000, 100_000, 500_000, 1_000_001, 5e6, 25e6,
  1e8, 1e9,
];

/** What the level after `level` takes. null when it is not found yet, or at
 *  the highest level. */
export const vialPrice = (
  level: number
): { material: number; liquid: number } | null =>
  level < 1 || level >= HIGHEST_VIAL
    ? null
    : { material: VIAL_MATERIAL[level]!, liquid: 3 * level };
