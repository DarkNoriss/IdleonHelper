// The Minehead page's plan, kept off the render (ADR 0014): the page paints at
// once, and each part of the plan lands when the worker answers.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { DuePlan } from "@/shared/minehead/due";
import type { MineheadGlance } from "./glance";
import {
  createPlanKeeper,
  isPlanOf,
  type MineheadPlan,
  type PlanAsk,
  planningFor,
} from "./plan-keeper";
import { createMineheadPlanner } from "./plan-off-thread";

/** The app's one keeper; its worker starts with the first plan. */
const keeper = createPlanKeeper(createMineheadPlanner);

export type ShownPlan = {
  readonly plan: MineheadPlan;
  /** It is of an older Save with other Mine Currency; a new one is on its
   *  way. */
  readonly older: boolean;
};

export const planAskOf = (
  { planning }: MineheadGlance,
  currencyPerHour: number | null,
  baseDamage: number | null
): PlanAsk | null =>
  planning.kind === "possible"
    ? {
        input: { ...planning.input, currencyPerHour },
        hp: planning.hp,
        baseDamage,
      }
    : null;

/** The plan to show for `ask`: never one of another account state. */
export const shownPlan = (
  made: MineheadPlan | null,
  ask: PlanAsk
): ShownPlan => {
  const is = made === null ? "other" : isPlanOf(made, ask);
  return made === null || is === "other"
    ? { plan: planningFor(ask), older: false }
    : { plan: made, older: is === "older" };
};

/** What the rule of what is due needs of it. */
export const duePlanOf = (shown: ShownPlan | null): DuePlan => {
  if (shown === null) {
    return "failed";
  }
  const { buys } = shown.plan;
  if (shown.older || buys.kind === "planning") {
    return "pending";
  }
  return buys.kind === "ready" ? buys.answer : "failed";
};

/** null when there is nothing to plan. */
export const usePlan = (
  glance: MineheadGlance | null,
  currencyPerHour: number | null,
  baseDamage: number | null
): ShownPlan | null => {
  const ask = useMemo(
    () => glance && planAskOf(glance, currencyPerHour, baseDamage),
    [glance, currencyPerHour, baseDamage]
  );
  const made = useSyncExternalStore(keeper.subscribe, keeper.plan, keeper.plan);
  useEffect(() => {
    if (ask !== null) {
      keeper.want(ask);
    }
  }, [ask]);
  return ask && shownPlan(made, ask);
};
