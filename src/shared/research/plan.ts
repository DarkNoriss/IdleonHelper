/**
 * The plans the Research page shows (#410, #412, #414): the buys, and what the
 * `lenses` and `shapes` jobs do for the Save, on plain data. The jobs plan with
 * the same functions and the same numbers (ADR 0113).
 */
import { type BuyPlan, planBuys, pointsToSpend } from "./buy-plan";
import { PLAN_MULTIPLIER } from "./lens-plan";
import type { ResearchBonus } from "./rules";
import type { ShapePlanInput } from "./shape-plan";
import {
  planWeekLenses,
  planWeekShapes,
  type WeekLenses,
  type WeekShapes,
} from "./week-plan";

export type LayoutAnswer = {
  /** For the Grid shapes as they lie. */
  lenses: WeekLenses & {
    /** Bonuses counted as 0. */
    missing: ResearchBonus[];
  };
  /** For the Lenses as they lie. */
  shapes: WeekShapes;
};

export type BuyAnswer = BuyPlan & {
  /** The Research Points to spend; null when they are not known. The buys are
   *  then the next ones, however many can be paid. */
  points: number | null;
};

export type PlanJobInput = Pick<ShapePlanInput, "account" | "shapes"> & {
  /** The Research Points that missing bonuses give, as the screen showed
   *  them; null before it did. */
  hiddenPoints?: number | null;
};

export type PlanAnswer = LayoutAnswer & { buys: BuyAnswer };

/** How many levels to show while the Research Points are not known. */
const LEVELS_AHEAD = 10;

export const planJob = (given: PlanJobInput): PlanAnswer => {
  const input = { ...given, multiplier: PLAN_MULTIPLIER };
  const shapes = planWeekShapes(input);
  const points = pointsToSpend(input.account, input.hiddenPoints);
  return {
    lenses: { ...planWeekLenses(input), missing: shapes.missing },
    shapes,
    buys: {
      points,
      ...planBuys({
        ...input,
        points: points ?? LEVELS_AHEAD,
      }),
    },
  };
};
