// What the Construction page's planner works out for a Save (#518), as plain
// data for its worker.
import { parseConstructionSave } from "@/parsers/construction-save";
import { lockedCogSlots, openingHours } from "@/shared/construction/cog-slots";
import type { CogBoardGoal } from "@/shared/construction/goal";
import { type CogPlan, planCogs } from "@/shared/construction/plan";
import { constructionCogs, layCogs } from "@/shared/construction/rules";
import { type LaidBoard, layBoard } from "./glance";

export type BoardPlanJob = {
  /** The Save's text. */
  rawJson: string;
  goal: CogBoardGoal;
  /** The Flags are the player's. */
  flagsStay?: boolean;
  /** Of each search; the planner's own number when left out. */
  steps?: number;
};

export type BoardPlan = CogPlan & {
  after: LaidBoard;
  /** Hours until each locked Cog slot opens with the plan, by slot. One that
   *  takes no Flag is not in it. */
  hours: Map<number, number>;
};

export const planBoard = ({
  rawJson,
  goal,
  flagsStay = false,
  steps,
}: BoardPlanJob): BoardPlan => {
  const save = parseConstructionSave(JSON.parse(rawJson));
  if (save === null) {
    throw new Error("the Save holds no Construction");
  }
  const account = constructionCogs(save);
  const plan = planCogs(save, goal, { account, flagsStay, steps });
  return {
    ...plan,
    after: layBoard(account, plan.layout),
    hours: openingHours(
      lockedCogSlots(save),
      layCogs(account, plan.layout).flagRate
    ),
  };
};
