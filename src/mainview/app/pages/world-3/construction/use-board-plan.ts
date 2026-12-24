// The Cog board plan, kept off the render (ADR 0014): the page paints the
// board as it lies at once, and the plan lands when the worker answers.
import { useEffect, useState } from "react";
import type { CogBoardGoal } from "@/shared/construction/goal";
import {
  createPlanKeeper,
  type HeldPlan,
  type PlanKeeper,
  type SettledPlan,
} from "./plan-keeper";
import { createBoardPlanner } from "./plan-off-thread";

export type BoardPlanState = SettledPlan | { readonly kind: "planning" };

let shared: PlanKeeper | null = null;

/** The app's one keeper; its worker starts with the first plan. */
const pageKeeper = (): PlanKeeper =>
  (shared ??= createPlanKeeper(createBoardPlanner));

export const useBoardPlan = (
  /** The text of the Save the page shows; null for none to plan for. */
  rawJson: string | null,
  goal: CogBoardGoal,
  flagsStay: boolean
): BoardPlanState => {
  // The last one is shown at once on coming back to the page.
  const [landed, setLanded] = useState<HeldPlan | null>(
    () => shared?.held() ?? null
  );

  useEffect(() => {
    if (rawJson === null) {
      return;
    }
    let live = true;
    void pageKeeper()
      .work(rawJson, goal, flagsStay)
      .then((held) => {
        if (live) {
          setLanded(held);
        }
      });
    return () => {
      live = false;
    };
  }, [rawJson, goal, flagsStay]);

  return landed !== null &&
    landed.rawJson === rawJson &&
    landed.goal === goal &&
    landed.flagsStay === flagsStay
    ? landed.settled
    : { kind: "planning" };
};
