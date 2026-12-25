/**
 * The Bubble order: which Bubble gets the next upgrade. The Bubble goals come
 * first, from the top; past those the Bubble whose value grows by the largest
 * share with one upgrade.
 * @see docs/game-data/alchemy.md#particle-upgrades
 */
import {
  type AlchemyData,
  BUBBLES_PER_CAULDRON,
  CAULDRON_ORDER,
  type Range,
} from "@/types/alchemy";
import { type Bubble, bubbleAt, LAAARRRRYYYY } from "./bubbles";
import { bonusValue, levelsOfUpgrade } from "./formulas";

/** A level one Bubble is brought to before the order goes by growth. */
export type BubbleGoal = { flatIndex: number; level: number };

/** Its worth is more levels from every other upgrade, which its own growth
 *  does not show. Past 500 that pays back too slowly. */
export const DEFAULT_BUBBLE_GOALS: readonly BubbleGoal[] = [
  { flatIndex: LAAARRRRYYYY, level: 500 },
];

/** What the player says about the order. */
export type BubbleWishes = {
  /** The most wanted first. */
  goals: readonly BubbleGoal[];
  /** By `flatIndex`. */
  skipped: ReadonlySet<number>;
};

export const DEFAULT_BUBBLE_WISHES: BubbleWishes = {
  goals: DEFAULT_BUBBLE_GOALS,
  skipped: new Set(),
};

export type OrderedBubble = {
  bubble: Bubble;
  level: number;
  why:
    | { kind: "goal"; level: number }
    /** `ln(value after / value now)` of one upgrade. */
    | { kind: "growth"; growth: number };
};

export type LeftOutBubble = {
  flatIndex: number;
  /** null for a place the app has no Bubble for. */
  bubble: Bubble | null;
  why:
    | "notFound"
    | "skipped"
    /** Its value has no limit, so its growth cannot be weighed against the
     *  others': only a goal upgrades it. */
    | "noHighestValue"
    /** The game keeps the place free. */
    | "placeholder"
    /** Found in the game, and not in the app's table. */
    | "unknownBubble"
    /** The Save does not say its level. */
    | "unknownLevel";
};

export type BubbleOrder = {
  order: OrderedBubble[];
  leftOut: LeftOutBubble[];
};

/** By `flatIndex`. A planned level need not be whole: an upgrade counts with the
 *  levels it gives on average. */
export type BubbleLevels = readonly (number | null)[];

export const flatLevels = (
  bubbleLevels: AlchemyData["bubbleLevels"]
): (number | null)[] =>
  CAULDRON_ORDER.flatMap((_, cauldron) =>
    Array.from(
      { length: BUBBLES_PER_CAULDRON },
      (__, i) => bubbleLevels[cauldron]?.[i] ?? null
    )
  );

/** Whether a Bubble's value nears a limit, so that its growth can be weighed
 *  against the others'. */
export const hasHighestValue = ({ curve }: Bubble): boolean =>
  curve === "decay" || curve === "decayMulti";

/** The levels an upgrade gives on average, by the percent of Laaarrrryyyy. */
export const averageLevels = (
  percent: number,
  kind: "normal" | "particle"
): number => {
  const { sure, lucky, chance } = levelsOfUpgrade(percent, kind);
  return sure + (lucky - sure) * chance;
};

/** The levels one upgrade gives on average, as Laaarrrryyyy itself rises: by
 *  the percent it gave at the levels before. */
export const levelsGivenAt = (
  levels: BubbleLevels,
  before: { levels: BubbleLevels; extraLevels: Range },
  kind: "normal" | "particle"
): number => {
  const then = before.levels[LAAARRRRYYYY] ?? 0;
  const bubble = bubbleAt(LAAARRRRYYYY)!;
  const grown =
    then > 0
      ? bonusValue(bubble, levels[LAAARRRRYYYY] ?? 0) / bonusValue(bubble, then)
      : 1;
  return averageLevels(before.extraLevels.least * grown, kind);
};

/** What the Bubble order is worked out from. */
export type BubbleOrderInput = BubbleWishes & {
  levels: BubbleLevels;
  /** By one upgrade, of any Bubble: see `averageLevels`. */
  levelsGiven: number;
};

const PLACES = CAULDRON_ORDER.length * BUBBLES_PER_CAULDRON;

/** Why a place is not in the order, whatever the goals say. */
const neverIn = (
  flatIndex: number,
  { levels, skipped }: BubbleOrderInput
): LeftOutBubble["why"] | null => {
  const level = levels[flatIndex] ?? null;
  if (bubbleAt(flatIndex) === null) {
    return level ? "unknownBubble" : "placeholder";
  }
  if (skipped.has(flatIndex)) {
    return "skipped";
  }
  return level === null ? "unknownLevel" : level <= 0 ? "notFound" : null;
};

/** The order for the next upgrade. Work it out again after each. */
export const bubbleOrder = (input: BubbleOrderInput): BubbleOrder => {
  const leftOut: LeftOutBubble[] = [];
  const goals = new Map<number, number>();
  for (const { flatIndex, level } of input.goals) {
    if ((input.levels[flatIndex] ?? 0) < level && !goals.has(flatIndex)) {
      goals.set(flatIndex, level);
    }
  }
  const wanted = new Map<number, OrderedBubble>();
  const grown: (OrderedBubble & { growth: number })[] = [];
  for (let flatIndex = 0; flatIndex < PLACES; flatIndex++) {
    const bubble = bubbleAt(flatIndex);
    const never = neverIn(flatIndex, input);
    if (never !== null || bubble === null) {
      leftOut.push({ flatIndex, bubble, why: never ?? "placeholder" });
      continue;
    }
    const level = input.levels[flatIndex]!;
    const goal = goals.get(flatIndex);
    if (goal !== undefined) {
      wanted.set(flatIndex, {
        bubble,
        level,
        why: { kind: "goal", level: goal },
      });
    } else if (hasHighestValue(bubble)) {
      const growth = Math.log(
        bonusValue(bubble, level + input.levelsGiven) /
          bonusValue(bubble, level)
      );
      grown.push({ bubble, level, why: { kind: "growth", growth }, growth });
    } else {
      leftOut.push({ flatIndex, bubble, why: "noHighestValue" });
    }
  }
  grown.sort((a, b) => b.growth - a.growth);
  return {
    // A Map keeps the goals as the player sorted them.
    order: [
      ...[...goals.keys()].flatMap((flatIndex) => wanted.get(flatIndex) ?? []),
      ...grown.map(({ bubble, level, why }) => ({ bubble, level, why })),
    ],
    leftOut,
  };
};
