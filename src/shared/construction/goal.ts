/**
 * What the Cog board and its Side columns are laid for (ADR 0061, 0082): the
 * mean of the logarithms of the three rates, each by its weight. 1% more of one rate
 * then counts the same whatever the board gives today, so plans made one after
 * another do not drift, and no rate is given up whole.
 */
import type { ConstructionSave } from "@/types/construction-save";
import { flagSlots } from "./cog-slots";
import { BOARD_PLACES, type CogBoard, type Rates } from "./rules";

export type CogBoardGoal = "auto" | "flags" | "build" | "exp";

/** The goals whose weights do not hang on a plan. */
export type FixedGoal = Exclude<CogBoardGoal, "auto">;

export type GoalWeights = Rates;

/** A board is laid again only from 1% of the goal on (ADR 0063). */
export const LEAST_GAIN = 0.01;

/** Keeps one Flaggy Small cog, and so the Flags filling. */
const LOW_FLAGGY = 0.05;

const WEIGHTS: Record<FixedGoal, GoalWeights> = {
  flags: { flaggyRate: 4, constructionExp: 1, buildRate: 1 },
  build: { flaggyRate: LOW_FLAGGY, constructionExp: 1, buildRate: 4 },
  exp: { flaggyRate: LOW_FLAGGY, constructionExp: 4, buildRate: 1 },
};

/** With no locked Cog slot a Flag could stand on, the Flaggy rate does
 *  nothing. */
export const goalWeights = (
  save: ConstructionSave,
  goal: FixedGoal
): GoalWeights =>
  flagSlots(save).length > 0
    ? WEIGHTS[goal]
    : { ...WEIGHTS[goal], flaggyRate: 0 };

// ── Auto ────────────────────────────────────────────────────────────────────

/** `auto` counts the Flaggy rate fully while the next Cog slot opens within so
 *  many days. */
export const WITHIN_DAYS = 365;

/** What `auto` plans for first: the days to the next Cog slot are those of
 *  that board, whichever one lies there (ADR 0082). */
export const MEASURED_FOR: GoalWeights = {
  flaggyRate: 1,
  constructionExp: 1,
  buildRate: 4,
};

/** What the board planned for `MEASURED_FOR` gives. */
export type AutoMeasure = {
  /** The first Cog slot to open; null when no Flag gets one open. */
  next: { slot: number; days: number } | null;
  flaggyRate: number;
};

/** The weights of `auto`; null for the measure with nothing left for a Flag to
 *  open. The Flaggy rate never weighs 0 before that, or the Flags would hardly
 *  fill. */
export const autoWeights = (measured: AutoMeasure | null): GoalWeights => {
  if (measured === null) {
    return { ...MEASURED_FOR, flaggyRate: 0 };
  }
  const { next } = measured;
  return next !== null && next.days <= WITHIN_DAYS
    ? MEASURED_FOR
    : { ...MEASURED_FOR, flaggyRate: LOW_FLAGGY };
};

/** A rate of nothing has no logarithm. This is far below any that counts. */
const NOTHING = 1e-6;

const part = (weight: number, rate: number): number =>
  weight === 0 ? 0 : weight * Math.log(Math.max(rate, NOTHING));

/** The score of three rates: a difference of 0.01 is 1% of the goal. */
export const scoreRates = (weights: GoalWeights, rates: Rates): number =>
  (part(weights.buildRate, rates.buildRate) +
    part(weights.constructionExp, rates.constructionExp) +
    part(weights.flaggyRate, rates.flaggyRate)) /
  (weights.buildRate + weights.constructionExp + weights.flaggyRate);

/** The score of a board. A Cog's boost on a Flag counts as Flaggy rate. */
export const goalScore = (
  save: ConstructionSave,
  weights: GoalWeights,
  /** The Cog slots the Flags stand on. */
  flags: readonly number[] = flagSlots(save)
): ((board: CogBoard) => number) => {
  const onBoard = flags.filter((slot) => slot < BOARD_PLACES);
  if (weights.flaggyRate === 0 || onBoard.length === 0) {
    return (board) => scoreRates(weights, board.rates());
  }
  return (board) => {
    const boosts = onBoard.reduce(
      (sum, slot) => sum + board.boostsAt(slot).flags,
      0
    );
    // The mean over all Flags. No Cog reaches one in a Side column.
    const boost = 1 + boosts / 100 / flags.length;
    const rates = board.rates();
    return scoreRates(weights, {
      ...rates,
      flaggyRate: rates.flaggyRate * boost,
    });
  };
};
