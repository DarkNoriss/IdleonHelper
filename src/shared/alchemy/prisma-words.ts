/** Why no Prisma bubble is made, as the player reads it on the page and in the
 *  log. */
import { bubbleLabel } from "./bubble-labels";
import {
  FRAGMENTS_PER_PRISMA,
  type PrismaLeftOut,
  type PrismaPlan,
} from "./prisma-order";

export const NOT_UNDONE = "a Prisma bubble cannot be undone";

export const PRISMA_LEFT_OUT: Record<PrismaLeftOut["why"], string> = {
  active: "an active Bubble cannot be a Prisma bubble",
  offList: "it is not in the Prisma order",
  done: "it is a Prisma bubble by now",
  notFound: "it is not found yet",
  unread: "the Save does not say its level",
  tooFewFragments: "too few fragments are left for it",
};

/** null when some can be made. */
export const whyNoPrisma = (
  plan: PrismaPlan | null,
  fragments: number | null,
  order: readonly number[]
): string | null => {
  if (plan === null) {
    return "the Save does not say the fragments or the Prisma bubbles";
  }
  if (plan.make.length > 0) {
    return null;
  }
  if (plan.next) {
    return `next is ${bubbleLabel(plan.next)}, at ${Math.floor(fragments ?? 0)} of ${FRAGMENTS_PER_PRISMA} fragments`;
  }
  if (plan.unread) {
    return `the Save does not say the level of ${bubbleLabel(plan.unread)}`;
  }
  return order.length === 0
    ? "the Prisma order is empty"
    : plan.passedOver.length > 0
      ? "the rest of the Prisma order is not found yet"
      : "all of the Prisma order is done";
};
