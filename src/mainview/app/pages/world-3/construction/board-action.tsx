import type { ReactNode } from "react";
import type { CogBoardGoal } from "@/shared/construction/goal";
import { TOTAL_NAMES } from "@/shared/construction/totals";
import { SAVE_TRAVEL_MS } from "@/shared/save-lag";
import type { BoardLaying } from "@/types/scripts";
import { ActionLine } from "./action-line";
import type { ConstructionGlance } from "./glance";
import { NO_PLAN } from "./plan-words";
import type { BoardPlanState } from "./use-board-plan";
import { amount, count } from "./words";

export const BOARD_LABEL = "lay the Cog board";

/** The button for a goal; with `flagsStay` the Flags are the player's. */
export type BoardButton = (goal: CogBoardGoal, flagsStay: boolean) => ReactNode;

/** Whether the Save may be older than what the Script laid. */
const isBehind = (
  { due: { receivedAt } }: ConstructionGlance,
  laying: BoardLaying
): boolean => receivedAt === null || receivedAt <= laying.at + SAVE_TRAVEL_MS;

const NO_LOSS = "No Cog is lost. It works from any map";

/** What the `board` mode does, as far as the Save shows it. */
const pressText = (
  glance: ConstructionGlance,
  plan: BoardPlanState,
  laying: BoardLaying | null
): string => {
  if (laying !== null && laying.drags > 0 && isBehind(glance, laying)) {
    return `The Script made ${count(laying.drags, "drag")}, which this Save does not show yet: it goes on from there`;
  }
  switch (plan.kind) {
    case "planning":
      return "Lays the best Cog board it finds for the goal. The page still plans";
    case "ready":
      return plan.plan.drags.length === 0
        ? "Moves nothing: the Cog board is good as it is"
        : `Lays the plan with ${count(plan.plan.drags.length, "drag")}. When the screen does not show what the plan expects, it waits up to 5 minutes for a newer Save. ${NO_LOSS}`;
    default:
      return NO_PLAN[plan.kind];
  }
};

/** What the totals said when they were not as the rules give. */
const offText = ({ drags, off }: BoardLaying): string =>
  `${drags === 0 ? "No Cog was moved" : "The Cog board stays as it was laid"}, as the game shows other totals than expected: ${off
    .map(
      ({ total, screen, rules }) =>
        `${TOTAL_NAMES[total]} ${amount(screen)}, expected ${amount(rules)}`
    )
    .join("; ")}.`;

export const BoardAction = ({
  glance,
  plan,
  laying,
  button,
}: {
  glance: ConstructionGlance;
  plan: BoardPlanState;
  laying: BoardLaying | null;
  button: ReactNode;
}) => (
  <ActionLine button={button} job="board">
    {pressText(glance, plan, laying)}.
    {laying !== null && laying.off.length > 0 && (
      <span className="block text-warn">{offText(laying)}</span>
    )}
  </ActionLine>
);
