// What the Research page's planner works out for an account (#410, #414), as plain
// data for its worker.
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

export const planJob = (input: ShapePlanInput): LensAnswer => {
  const { lenses, shapes } = planLayout(input);
  return { ...lenses, in30Days: forecastLenses(input, lenses), shapes };
};
