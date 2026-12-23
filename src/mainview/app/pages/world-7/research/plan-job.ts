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
};

export type PlanAnswer = LensAnswer & { buys: BuyAnswer };

/** How many levels to show while the Research Points are not known. */
const LEVELS_AHEAD = 10;

export const planJob = (input: PlanJobInput): PlanAnswer => {
  const { lenses, shapes } = planLayout(input);
  const points = pointsToSpend(input.account);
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
