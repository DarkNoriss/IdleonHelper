// What is due and what comes later by the rules Construction Auto goes by
// (#521), for the Save and the plan on the page. It plans nothing, so the
// render may ask it.
import {
  comingUp,
  type DuePlan,
  decideDue,
  type LaterEvent,
  type Verdicts,
} from "@/shared/construction/due";
import { isJewelCogsOnly } from "@/shared/construction/settings";
import { type AutoView, isLayingStopped, NO_AUTO } from "./auto-view";
import type { ConstructionGlance } from "./glance";
import type { BoardPlanState } from "./use-board-plan";

const duePlanOf = (state: BoardPlanState): DuePlan => {
  if (state.kind !== "ready") {
    return state.kind === "planning" ? "pending" : "failed";
  }
  const { drags, gain, hours, used } = state.plan;
  return { drags: drags.length, gain, hours, used };
};

export const dueNow = (
  { due: save }: ConstructionGlance,
  state: BoardPlanState,
  /** By our clock. */
  now: number,
  auto: AutoView = NO_AUTO
): { verdicts: Verdicts; later: LaterEvent[] } => {
  const plan = duePlanOf(state);
  return {
    verdicts: decideDue({
      save,
      plan,
      now,
      switches: auto.switches,
      jewelCogsOnly: isJewelCogsOnly({ hunt: auto.hunt.isSwitchedOn }),
      isHunting: auto.hunt.isOn,
      holds: { board: isLayingStopped(auto) ? "formulaOff" : null },
    }),
    later: comingUp({ save, plan, now }),
  };
};
