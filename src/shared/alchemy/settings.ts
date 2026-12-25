/** What the player sets for Alchemy (#645). The page keeps it over a restart
 *  as plain lists, and gives it to the planner as wishes. */
import { DEFAULT_BUY_WISHES } from "./bubble-buys";
import { type BubbleGoal, DEFAULT_BUBBLE_GOALS } from "./bubble-order";
import { bubbleAt } from "./bubbles";
import { type AlchemyWishes, DEFAULT_ALCHEMY_WISHES } from "./day-plan";
import { DEFAULT_PRISMA_ORDER } from "./prisma-order";

export type AlchemySettings = {
  /** The most wanted first. */
  goals: readonly BubbleGoal[];
  /** By `flatIndex`, as is `prismaOrder`. */
  skippedBubbles: readonly number[];
  prismaOrder: readonly number[];
  /** Percent: see `BuyWishes`. */
  stopAt: number;
  mostOfHeld: number;
};

export const ALCHEMY_DEFAULTS: AlchemySettings = {
  goals: DEFAULT_BUBBLE_GOALS,
  skippedBubbles: [],
  prismaOrder: DEFAULT_PRISMA_ORDER,
  stopAt: DEFAULT_BUY_WISHES.stopAt,
  mostOfHeld: DEFAULT_BUY_WISHES.mostOfHeld,
};

export const isPercent = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 100;

export const isGoalLevel = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 1;

const canBePrisma = (flatIndex: number): boolean =>
  bubbleAt(flatIndex)?.active === false;

/** Settings kept by another version, or none: what they lack is filled in, and
 *  what this version cannot use is left out. */
export const settingsOf = (
  stored?: Partial<AlchemySettings>
): AlchemySettings => {
  const { goals, skippedBubbles, prismaOrder, stopAt, mostOfHeld } =
    stored ?? {};
  return {
    goals: Array.isArray(goals)
      ? (goals as BubbleGoal[]).filter(
          (goal, i, all) =>
            bubbleAt(goal?.flatIndex) !== null &&
            isGoalLevel(goal.level) &&
            all.findIndex((one) => one?.flatIndex === goal.flatIndex) === i
        )
      : ALCHEMY_DEFAULTS.goals,
    skippedBubbles: Array.isArray(skippedBubbles)
      ? [...new Set(skippedBubbles as number[])].filter(
          (flatIndex) => bubbleAt(flatIndex) !== null
        )
      : ALCHEMY_DEFAULTS.skippedBubbles,
    prismaOrder: Array.isArray(prismaOrder)
      ? [...new Set(prismaOrder as number[])].filter(canBePrisma)
      : ALCHEMY_DEFAULTS.prismaOrder,
    stopAt: isPercent(stopAt) ? stopAt : ALCHEMY_DEFAULTS.stopAt,
    mostOfHeld: isPercent(mostOfHeld)
      ? mostOfHeld
      : ALCHEMY_DEFAULTS.mostOfHeld,
  };
};

export const wishesOf = ({
  goals,
  skippedBubbles,
  stopAt,
  mostOfHeld,
}: AlchemySettings): AlchemyWishes => ({
  ...DEFAULT_ALCHEMY_WISHES,
  goals,
  skipped: new Set(skippedBubbles),
  stopAt,
  mostOfHeld,
});

/** A list with one entry `by` places further down, at most to an end. */
export const moved = <T>(list: readonly T[], from: number, by: number): T[] => {
  const rest = list.filter((_, i) => i !== from);
  const to = Math.max(0, Math.min(rest.length, from + by));
  return [...rest.slice(0, to), list[from]!, ...rest.slice(to)];
};
