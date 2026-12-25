// What the `board` mode has worked out for it, as plain data for its worker.

import { orderDrags } from "../../../../shared/construction/cog-drags";
import type { CogBoardGoal } from "../../../../shared/construction/goal";
import {
  type KeptBoard,
  layoutOfKept,
} from "../../../../shared/construction/kept-board";
import { type CogPlan, planCogs } from "../../../../shared/construction/plan";
import { constructionCogs } from "../../../../shared/construction/rules";
import { trashable } from "../../../../shared/construction/trash-list";
import type { KnownCogs } from "./cog-memory";

export type BoardRequest = {
  known: KnownCogs;
  goal: CogBoardGoal;
  /** A board to lay as it is, in place of the plan. */
  given: KeptBoard | null;
  /** The Flags are the player's. */
  flagsStay?: boolean;
  /** Of each search; the planner's own number when left out. */
  steps?: number;
};

export type BoardJob = Pick<CogPlan, "drags" | "layout"> & {
  /** Null for a given board. */
  gain: number | null;
  /** Characters that no Spare place is free for. */
  staying: number;
  /** Cogs of a given board that are not there any more. */
  missing: number;
  /** Places of the Surplus Cogs that the plan does not use; none for a given
   *  board, which does not say. */
  trashable: number[];
};

export const boardJob = ({
  known: { save, layout },
  goal,
  given,
  flagsStay,
  steps,
}: BoardRequest): BoardJob => {
  const account = constructionCogs(save);
  if (given !== null) {
    const target = layoutOfKept(save, layout, given);
    const order = orderDrags(save, account, layout, target.layout);
    return {
      drags: order.drags,
      layout: order.layout,
      gain: null,
      staying: order.staying.length,
      missing: target.missing,
      trashable: [],
    };
  }
  const plan = planCogs(save, goal, { account, layout, flagsStay, steps });
  return {
    drags: plan.drags,
    layout: plan.layout,
    gain: plan.gain,
    staying: plan.staying.length,
    missing: 0,
    trashable: trashable(save, { ...account, layout }, plan.used),
  };
};
