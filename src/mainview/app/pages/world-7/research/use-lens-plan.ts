// The plans for the Lenses, the Grid shapes and the buys, kept off the render
// (ADR 0014): the page paints today's
// layout at once and the plan lands when the worker answers.
import { useEffect, useState } from "react";
import { assumedMultiplier } from "@/shared/research/lens-plan";
import type { ResearchAccount } from "@/shared/research/rules";
import type { GridShape } from "@/types/research";
import type { PlanAnswer } from "./plan-job";
import { pageResearchPlanner } from "./plan-off-thread";

export type LensPlanState =
  /** Nothing to plan for: the Research level is not known. */
  | { readonly kind: "none" }
  | { readonly kind: "planning" }
  | { readonly kind: "failed" }
  | { readonly kind: "ready"; readonly answer: PlanAnswer };

type Planned = {
  readonly account: ResearchAccount;
  readonly measured: number | null;
  readonly answer: PlanAnswer | null;
};

/** The last plan made, so coming back to the page shows it at once. */
let last: Planned | null = null;

export const useLensPlan = (
  account: ResearchAccount | null,
  /** The Research multiplier two Saves gave. */
  measured: number | null,
  /** Where the Grid shapes lie in the Save that `account` is of. */
  shapes: readonly GridShape[]
): LensPlanState => {
  const [planned, setPlanned] = useState<Planned | null>(last);

  useEffect(() => {
    if (
      account === null ||
      (last?.account === account && last.measured === measured)
    ) {
      return;
    }
    let live = true;
    const land = (answer: PlanAnswer | null) => {
      if (live) {
        last = { account, measured, answer };
        setPlanned(last);
      }
    };
    void pageResearchPlanner()
      .ask({
        account,
        multiplier: assumedMultiplier(account, measured),
        shapes,
      })
      .then(land, (error: unknown) => {
        console.error("Failed to plan the Research layout:", error);
        land(null);
      });
    return () => {
      live = false;
    };
  }, [account, measured, shapes]);

  if (account === null) {
    return { kind: "none" };
  }
  if (planned?.account !== account || planned.measured !== measured) {
    return { kind: "planning" };
  }
  return planned.answer === null
    ? { kind: "failed" }
    : { kind: "ready", answer: planned.answer };
};
