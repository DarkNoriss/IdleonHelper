// What the Research page's planner works out for an account (#410, #412, #414), as
// plain data for its worker.
import {
  type BuyPlan,
  planBuys,
  pointsToSpend,
} from "@/shared/research/buy-plan";
import {
  forecastLenses,
  type LensForecast,
  type LensPlans,
} from "@/shared/research/lens-plan";
import {
  type LayoutPlans,
  planLayout,
  type ShapePlanInput,
} from "@/shared/research/shape-plan";

export type LensAnswer = LensPlans & {
  /** The change of the Research EXP earned in 30 days, by plan. */
  in30Days: LensForecast;
  /** The Grid shapes for the Lenses of `invest`. */
  shapes: LayoutPlans["shapes"];
};

export type BuyAnswer = BuyPlan & {
  /** The Research Points to spend; null when they are not known. The buys are
   *  then the next ones, however many can be paid. */
  points: number | null;
};

export type PlanAnswer = LensAnswer & { buys: BuyAnswer };

/** How many levels to show while the Research Points are not known. */
const LEVELS_AHEAD = 10;

export const planJob = (input: ShapePlanInput): PlanAnswer => {
  const { lenses, shapes } = planLayout(input);
  const points = pointsToSpend(input.account);
  return {
    ...lenses,
    in30Days: forecastLenses(input, lenses),
    shapes,
    buys: {
      points,
      ...planBuys({
        ...input,
        // Nothing measures it yet (#415).
        additiveMeasured: false,
        points: points ?? LEVELS_AHEAD,
      }),
    },
  };
};
