import type { ReactNode } from "react";
import type { CogBoardGoal } from "@/shared/construction/goal";
import { type ListedCog, listedCog } from "@/shared/construction/trash-list";
import { ActionLine } from "./action-line";
import { cogAt } from "./cog-words";
import type { ConstructionGlance } from "./glance";
import { trashList } from "./jobs-words";
import { NO_PLAN } from "./plan-words";
import type { BoardPlanState } from "./use-board-plan";
import { count } from "./words";

export const TRASH_LABEL = "trash Surplus Cogs for good";

/** The button for what the page lists now. */
export type TrashButton = (goal: CogBoardGoal, list: ListedCog[]) => ReactNode;

const listOf = (
  glance: ConstructionGlance,
  plan: BoardPlanState
): ListedCog[] =>
  plan.kind === "ready"
    ? trashList(glance, plan.plan).flatMap((place) => {
        const cog = cogAt(glance, glance.today, place);
        return cog ? [listedCog(place, cog)] : [];
      })
    : [];

const pressText = (plan: BoardPlanState, listed: number): string => {
  if (plan.kind !== "ready") {
    return plan.kind === "planning"
      ? "Trashes nothing yet: the list waits for the plan. Planning…"
      : `Trashes nothing: the list needs the plan. ${NO_PLAN[plan.kind]}`;
  }
  return listed === 0
    ? "Trashes nothing: the list is empty"
    : `Trashes the ${count(listed, "Cog")} of the list below, and no other. A trashed Cog is gone for good. It trashes only what a new Save still calls Surplus and what the game shows with the numbers of the Save, and nothing at all when one of them does not fit. It may wait up to 5 minutes for a Save`;
};

export const TrashAction = ({
  glance,
  goal,
  plan,
  button,
}: {
  glance: ConstructionGlance;
  goal: CogBoardGoal;
  plan: BoardPlanState;
  button: TrashButton;
}) => {
  const list = listOf(glance, plan);
  return (
    <ActionLine button={button(goal, list)} job="trash">
      {pressText(plan, list.length)}.
    </ActionLine>
  );
};
