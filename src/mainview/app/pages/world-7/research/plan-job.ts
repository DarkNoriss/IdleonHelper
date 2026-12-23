// What the Research page's planner works out for an account (#410), as plain
// data for its worker.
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

export const planJob = (input: LensPlanInput): LensAnswer => {
  const plans = planLenses(input);
  return { ...plans, in30Days: forecastLenses(input, plans) };
};
