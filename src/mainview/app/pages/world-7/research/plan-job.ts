// What the Research page's planner works out for an account (#410, #412), as
// plain data for its worker.
import {
  type BuyPlan,
  planBuys,
  pointsToSpend,
} from "@/shared/research/buy-plan";
import {
  forecastLenses,
  type LensForecast,
  type LensPlanInput,
  type LensPlans,
  planLenses,
} from "@/shared/research/lens-plan";

export type LensAnswer = LensPlans & {
  /** The change of the Research EXP earned in 30 days, by plan. */
  in30Days: LensForecast;
};

export type BuyAnswer = BuyPlan & {
  /** The Research Points to spend; null when they are not known. The buys are
   *  then the next ones, however many can be paid. */
  points: number | null;
};

export type PlanAnswer = LensAnswer & { buys: BuyAnswer };

/** How many levels to show while the Research Points are not known. */
const LEVELS_AHEAD = 10;

export const planJob = (input: LensPlanInput): PlanAnswer => {
  const plans = planLenses(input);
  const points = pointsToSpend(input.account);
  return {
    ...plans,
    in30Days: forecastLenses(input, plans),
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
