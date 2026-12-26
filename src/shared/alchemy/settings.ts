/** What the player sets for Alchemy (#645). The page keeps it over a restart
 *  as plain lists, and gives it to the planner as wishes. */
import { DEFAULT_BUY_WISHES } from "./bubble-buys";
import { type BubbleGoal, DEFAULT_BUBBLE_GOALS } from "./bubble-order";
import { BUBBLES, bubbleAt } from "./bubbles";
import { type AlchemyWishes, DEFAULT_ALCHEMY_WISHES } from "./day-plan";
import { ALCHEMY_JOBS, type AlchemySwitches } from "./due";
import type { Kept } from "./materials";
import { DEFAULT_PRISMA_ORDER } from "./prisma-order";
import { VIALS } from "./vials";

export type AlchemySettings = {
  /** The jobs that Alchemy Auto does. A one-use mode ignores its own. */
  switches: Readonly<AlchemySwitches>;
  /** The most wanted first. */
  goals: readonly BubbleGoal[];
  /** By `flatIndex`, as is `prismaOrder`. */
  skippedBubbles: readonly number[];
  prismaOrder: readonly number[];
  /** Percent: see `BuyWishes`. */
  stopAt: number;
  mostOfHeld: number;
  /** By the place in `VIALS`. */
  skippedVials: readonly number[];
  /** What no Vial, Vial attempt or normal upgrade takes, by the game's own item
   *  name. */
  keep: Kept;
  /** Percent, and characters: see `AlchemyWishes`. */
  coinShare: number;
  perCauldron: number;
  /** See `AlchemyWishes`. */
  poursOverflow: boolean;
};

/** All on but the one that cannot be undone (ADR 0100). */
const ALL_BUT_PRISMA = Object.fromEntries(
  ALCHEMY_JOBS.map((job) => [job, job !== "prisma"])
) as AlchemySwitches;

export const ALCHEMY_DEFAULTS: AlchemySettings = {
  switches: ALL_BUT_PRISMA,
  goals: DEFAULT_BUBBLE_GOALS,
  skippedBubbles: [],
  prismaOrder: DEFAULT_PRISMA_ORDER,
  stopAt: DEFAULT_BUY_WISHES.stopAt,
  mostOfHeld: DEFAULT_BUY_WISHES.mostOfHeld,
  skippedVials: [],
  keep: {},
  coinShare: DEFAULT_ALCHEMY_WISHES.coinShare,
  perCauldron: DEFAULT_ALCHEMY_WISHES.perCauldron,
  poursOverflow: DEFAULT_ALCHEMY_WISHES.poursOverflow,
};

/** The items an amount can be kept of: all that Vials and Bubbles take. */
export const KEEPABLE_ITEMS: readonly string[] = [
  ...new Set([
    ...VIALS.map(({ item }) => item),
    ...BUBBLES.flatMap(({ material }) => (material ? [material.item] : [])),
  ]),
];

/** The places of an Ivory cauldron, the most there are. */
const MOST_PLACES = 4;

export const isPercent = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 100;

export const isGoalLevel = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 1;

export const isKept = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 1;

export const isPerCauldron = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= MOST_PLACES;

const canBePrisma = (flatIndex: number): boolean =>
  bubbleAt(flatIndex)?.active === false;

/** Settings kept by another version, or none: what they lack is filled in, and
 *  what this version cannot use is left out. */
export const settingsOf = (
  stored?: Partial<AlchemySettings>
): AlchemySettings => {
  const {
    switches,
    goals,
    skippedBubbles,
    prismaOrder,
    stopAt,
    mostOfHeld,
    skippedVials,
    keep,
    coinShare,
    perCauldron,
    poursOverflow,
  } = stored ?? {};
  return {
    switches: Object.fromEntries(
      ALCHEMY_JOBS.map((job) => {
        const isOn: unknown = switches?.[job];
        return [
          job,
          typeof isOn === "boolean" ? isOn : ALCHEMY_DEFAULTS.switches[job],
        ];
      })
    ) as AlchemySwitches,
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
    skippedVials: Array.isArray(skippedVials)
      ? [...new Set(skippedVials as number[])].filter(
          (vial) => Number.isInteger(vial) && VIALS[vial] !== undefined
        )
      : ALCHEMY_DEFAULTS.skippedVials,
    keep: Object.fromEntries(
      Object.entries(keep ?? {}).filter(
        ([item, amount]) => KEEPABLE_ITEMS.includes(item) && isKept(amount)
      )
    ),
    coinShare: isPercent(coinShare) ? coinShare : ALCHEMY_DEFAULTS.coinShare,
    perCauldron: isPerCauldron(perCauldron)
      ? perCauldron
      : ALCHEMY_DEFAULTS.perCauldron,
    poursOverflow:
      typeof poursOverflow === "boolean"
        ? poursOverflow
        : ALCHEMY_DEFAULTS.poursOverflow,
  };
};

export const wishesOf = ({
  goals,
  skippedBubbles,
  stopAt,
  mostOfHeld,
  skippedVials,
  keep,
  coinShare,
  perCauldron,
  poursOverflow,
}: AlchemySettings): AlchemyWishes => ({
  ...DEFAULT_ALCHEMY_WISHES,
  goals,
  skipped: new Set(skippedBubbles),
  stopAt,
  mostOfHeld,
  skippedVials: new Set(skippedVials),
  keep,
  coinShare,
  perCauldron,
  poursOverflow,
});

/** A list with one entry `by` places further down, at most to an end. */
export const moved = <T>(list: readonly T[], from: number, by: number): T[] => {
  const rest = list.filter((_, i) => i !== from);
  const to = Math.max(0, Math.min(rest.length, from + by));
  return [...rest.slice(0, to), list[from]!, ...rest.slice(to)];
};
