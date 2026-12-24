/**
 * The one Research plan (#410, #412, #414, #420): the buys, the Lenses and the
 * Grid shapes for an account, on plain data. The page's worker and Research
 * Auto's ask the same, so the page shows what Research Auto will do.
 */
import { type BuyPlan, planBuys, pointsToSpend } from "./buy-plan";
import { forecastLenses, type LensForecast, type LensPlans } from "./lens-plan";
import {
  type LayoutPlans,
  planLayout,
  type ShapePlanInput,
} from "./shape-plan";

export type LensAnswer = LensPlans & {
  /** The change of the Research EXP earned in 30 days, by plan. */
  in30Days: LensForecast;
  /** The Grid shapes for the Lenses of `invest`. */
  shapes: LayoutPlans["shapes"];
  /** Whether the Additive part is measured (#415). */
  additiveMeasured: boolean;
};

export type BuyAnswer = BuyPlan & {
  /** The Research Points to spend; null when they are not known. The buys are
   *  then the next ones, however many can be paid. */
  points: number | null;
};

export type PlanJobInput = ShapePlanInput & {
  /** Whether `multiplier` rests on a measured Additive part. */
  additiveMeasured: boolean;
  /** The jobs that are left to the player: what they would move is fixed input
   *  for the others, and their own plan is only a suggestion. */
  leftToPlayer?: { lenses: boolean; shapes: boolean };
  /** The Research Points that missing bonuses give, as the screen showed
   *  them; null before it did. */
  hiddenPoints?: number | null;
};

export type PlanAnswer = LensAnswer & { buys: BuyAnswer };

/** How many levels to show while the Research Points are not known. */
const LEVELS_AHEAD = 10;

export const planJob = (input: PlanJobInput): PlanAnswer => {
  const { lenses, shapes } = planLayout(input, input.leftToPlayer);
  const points = pointsToSpend(input.account, input.hiddenPoints);
  return {
    ...lenses,
    in30Days: forecastLenses(input, lenses),
    shapes,
    additiveMeasured: input.additiveMeasured,
    buys: {
      points,
      ...planBuys({
        ...input,
        points: points ?? LEVELS_AHEAD,
      }),
    },
  };
};
