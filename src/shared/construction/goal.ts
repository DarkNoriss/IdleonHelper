/**
 * What the Cog board and its Side columns are laid for (ADR 0061): the mean of
 * the logarithms of the three rates, each by its weight. 1% more of one rate
 * then counts the same whatever the board gives today, so plans made one after
 * another do not drift, and no rate is given up whole.
 */
import type { ConstructionSave } from "@/types/construction-save";
import { flagSlots } from "./cog-slots";
import { BOARD_PLACES, type CogBoard, type Rates } from "./rules";

export type CogBoardGoal = "auto" | "flags" | "build" | "exp";

export type GoalWeights = Rates;

/** A board is laid again only from 1% of the goal on (ADR 0063). */
export const LEAST_GAIN = 0.01;

/** The Flaggy rate leads, and the other two count a little. */
const FLAGS_FIRST: GoalWeights = {
  flaggyRate: 4,
  constructionExp: 1,
  buildRate: 1,
};

/** The Flaggy rate's 0.05 keeps one Flaggy Small cog. */
const WEIGHTS: Record<CogBoardGoal, GoalWeights> = {
  auto: FLAGS_FIRST,
  flags: FLAGS_FIRST,
  build: { flaggyRate: 0.05, constructionExp: 1, buildRate: 4 },
  exp: { flaggyRate: 0.05, constructionExp: 4, buildRate: 1 },
};

/** With no locked Cog slot a Flag could stand on, the Flaggy rate does
 *  nothing. */
export const goalWeights = (
  save: ConstructionSave,
  goal: CogBoardGoal
): GoalWeights =>
  flagSlots(save).length > 0
    ? WEIGHTS[goal]
    : { ...WEIGHTS[goal], flaggyRate: 0 };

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
