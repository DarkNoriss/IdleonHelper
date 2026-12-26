/**
 * The Prisma order: which Bubbles become Prisma bubbles, the most wanted
 * first. It cannot be undone in the game, so a Bubble off the list is never
 * planned.
 */
import type { AlchemyData } from "@/types/alchemy";
import { flatLevels } from "./bubble-order";
import { BUBBLES, type Bubble, bubbleAt } from "./bubbles";

/** The list every account starts from, written by the player, by the names in
 *  the game. */
export const PRISMATIC_ORDER: readonly string[] = [
  "Laaarrrryyyy",
  "Diamond Chef",
  "Codfrey Rulz Ok",
  "Severapurple",
  "Multorange",
  "Tachyon Bubble",
  "Carpenter",
  "Mage Is Best",
  "Warriors Rule",
  "Startue Exp",
  "Double Pagey",
  "Kattle Da Goat",
  "Premigreen",
  "Archer Or Bust",
  "Spapunkie",
  "Shimmeron",
  "Dust Bubble",
  "Bone Bubble",
  "Faster Nrg",
  "Slabi Strength",
  "Tome Strength",
  "Roid Ragin",
  "Swift Steppin",
  "Stable Jenius",
  "Droppin Loads",
] as const;

/** The same list by `flatIndex`. */
export const DEFAULT_PRISMA_ORDER: readonly number[] = PRISMATIC_ORDER.flatMap(
  (name) =>
    BUBBLES.filter((bubble) => bubble.name === name).map(
      ({ flatIndex }) => flatIndex
    )
);

export const FRAGMENTS_PER_PRISMA = 10;

export type PrismaPlan = {
  /** What the fragments pay for, in the order to make them. */
  make: Bubble[];
  /** The next one the fragments do not pay for. null when the list is used
   *  up, or when a level before it cannot be read. */
  next: Bubble | null;
  /** Those of the list before `next` that cannot be made. */
  passedOver: { bubble: Bubble; why: "notFound" | "active" }[];
  /** Its level cannot be read, so nothing after it is planned: a Bubble
   *  lower down would take its fragments for good. */
  unread: Bubble | null;
};

/** null when the Save does not say the fragments or the Prisma bubbles. */
export const planPrismaBubbles = (
  {
    bubbleLevels,
    prismaFragments,
    prismaticBubbleFlatIndices: prismatic,
  }: Pick<
    AlchemyData,
    "bubbleLevels" | "prismaFragments" | "prismaticBubbleFlatIndices"
  >,
  order: readonly number[]
): PrismaPlan | null => {
  if (prismaFragments === null || prismatic === null) {
    return null;
  }
  const levels = flatLevels(bubbleLevels);
  const pays = Math.floor(prismaFragments / FRAGMENTS_PER_PRISMA);
  const plan: PrismaPlan = {
    make: [],
    next: null,
    passedOver: [],
    unread: null,
  };
  for (const flatIndex of new Set(order)) {
    const bubble = bubbleAt(flatIndex);
    if (bubble === null || prismatic.has(flatIndex)) {
      continue;
    }
    const level = levels[flatIndex] ?? null;
    if (bubble.active) {
      plan.passedOver.push({ bubble, why: "active" });
    } else if (level === null) {
      plan.unread = bubble;
      break;
    } else if (level <= 0) {
      plan.passedOver.push({ bubble, why: "notFound" });
    } else if (plan.make.length >= pays) {
      plan.next = bubble;
      break;
    } else {
      plan.make.push(bubble);
    }
  }
  return plan;
};

export type PrismaLeftOut = {
  flatIndex: number;
  why:
    | "active"
    | "offList"
    | "done"
    | "notFound"
    | "unread"
    | "tooFewFragments";
};

/**
 * Of the Bubbles that the page named, those to make now. Never another one,
 * also when the order would name others by now. null when the Save does not say
 * the fragments or the Prisma bubbles.
 */
export const planNamedPrisma = (
  {
    bubbleLevels,
    prismaFragments,
    prismaticBubbleFlatIndices: prismatic,
  }: Parameters<typeof planPrismaBubbles>[0],
  order: readonly number[],
  named: readonly number[]
): { make: Bubble[]; leftOut: PrismaLeftOut[] } | null => {
  if (prismaFragments === null || prismatic === null) {
    return null;
  }
  const levels = flatLevels(bubbleLevels);
  const pays = Math.floor(prismaFragments / FRAGMENTS_PER_PRISMA);
  const make: Bubble[] = [];
  const leftOut: PrismaLeftOut[] = [];
  for (const flatIndex of new Set(named)) {
    const bubble = bubbleAt(flatIndex);
    const level = levels[flatIndex] ?? null;
    const why: PrismaLeftOut["why"] | null = bubble?.active
      ? "active"
      : bubble === null || !order.includes(flatIndex)
        ? "offList"
        : prismatic.has(flatIndex)
          ? "done"
          : level === null
            ? "unread"
            : level <= 0
              ? "notFound"
              : make.length >= pays
                ? "tooFewFragments"
                : null;
    if (bubble !== null && why === null) {
      make.push(bubble);
    } else {
      leftOut.push({ flatIndex, why: why ?? "offList" });
    }
  }
  return { make, leftOut };
};
