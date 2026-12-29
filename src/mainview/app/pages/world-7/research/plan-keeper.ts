// The Research page's plan from Save to Save (#660): a newer Save in which the
// planners read the same keeps the plan, or the one on its way.
import { planKeyOf } from "@/shared/research/due-now";
import type { PlanAnswer, PlanJobInput } from "@/shared/research/plan";
import type { ResearchPlanner } from "./plan-off-thread";

export type LensPlanState =
  /** Nothing to plan for: the Research level is not known. */
  | { readonly kind: "none" }
  | { readonly kind: "planning" }
  | { readonly kind: "failed" }
  | { readonly kind: "ready"; readonly answer: PlanAnswer };

/** `account` is a new object with each Save read. */
export type PlanAsk = PlanJobInput;

type Planned = {
  readonly key: string;
  /** Of the Save it was last asked for. */
  readonly account: PlanAsk["account"];
  /** null when it failed. */
  readonly answer: PlanAnswer | null;
};

/** Whether a plan is all there is to have for a Save: one that failed is tried
 *  again at the next. */
const isDone = (planned: Planned | null, key: string, { account }: PlanAsk) =>
  planned?.key === key &&
  (planned.answer !== null || planned.account === account);

/** What to show for a Save: never the plan of another input. */
export const planStateFor = (
  planned: Planned | null,
  ask: PlanAsk | null
): LensPlanState => {
  if (ask === null) {
    return { kind: "none" };
  }
  if (planned === null || !isDone(planned, planKeyOf(ask), ask)) {
    return { kind: "planning" };
  }
  return planned.answer === null
    ? { kind: "failed" }
    : { kind: "ready", answer: planned.answer };
};

export const createPlanKeeper = (
  plan: (
    ...args: Required<Parameters<ResearchPlanner["ask"]>>
  ) => Promise<PlanAnswer>
) => {
  /** The last plan made, so coming back to the page shows it at once. */
  let last: Planned | null = null;
  let onItsWay: {
    key: string;
    account: PlanAsk["account"];
    readonly superseded: AbortController;
  } | null = null;
  const listeners = new Set<() => void>();

  return {
    last: () => last,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Plans for a Save unless its plan is there or on its way; null when
     *  nobody waits for one. */
    want: (ask: PlanAsk | null): void => {
      const key = ask && planKeyOf(ask);
      if (ask !== null && onItsWay?.key === key) {
        onItsWay!.account = ask.account;
        return;
      }
      // A plan takes seconds, so one that nobody waits for any more is ended.
      onItsWay?.superseded.abort();
      onItsWay = null;
      if (ask === null || key === null || isDone(last, key, ask)) {
        return;
      }
      const mine = {
        key,
        account: ask.account,
        superseded: new AbortController(),
      };
      onItsWay = mine;
      const land = (answer: PlanAnswer | null) => {
        if (onItsWay === mine) {
          onItsWay = null;
          last = { key, account: mine.account, answer };
          for (const listener of listeners) {
            listener();
          }
        }
      };
      void plan(ask, mine.superseded.signal).then(land, (error: unknown) => {
        if (onItsWay === mine) {
          console.error("Failed to plan the Research layout:", error);
          land(null);
        }
      });
    },
  };
};
