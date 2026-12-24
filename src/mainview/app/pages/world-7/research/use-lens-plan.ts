// The plans for the Lenses, the Grid shapes and the buys, kept off the render
// (ADR 0014): the page paints today's
// layout at once and the plan lands when the worker answers.
import { useEffect, useState } from "react";
import { outsideOf } from "@/shared/research/additive-part";
import type { PlanAnswer } from "@/shared/research/plan";
import type {
  OutsideMultiplier,
  ResearchAccount,
} from "@/shared/research/rules";
import type { GridShape } from "@/types/research";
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
  readonly known: OutsideMultiplier | null;
  readonly given: string;
  readonly answer: PlanAnswer | null;
};

/** What the player and the screen give a plan (#420). */
type Given = {
  /** Whether the Lenses are the player's to move. */
  lensesStay: boolean;
  shapesStay: boolean;
  /** Research Points that the screen shows and the Save does not explain. */
  hiddenPoints: number | null;
};

/** The last plan made, so coming back to the page shows it at once. */
let last: Planned | null = null;

export const useLensPlan = (
  account: ResearchAccount | null,
  /** The Research multiplier two Saves gave. */
  measured: number | null,
  /** The multiplier outside a plan, as a Run measured it. */
  known: OutsideMultiplier | null,
  /** Where the Grid shapes lie in the Save that `account` is of. */
  shapes: readonly GridShape[],
  { lensesStay, shapesStay, hiddenPoints }: Given
): LensPlanState => {
  const given = JSON.stringify([lensesStay, shapesStay, hiddenPoints]);
  const [planned, setPlanned] = useState<Planned | null>(last);

  useEffect(() => {
    if (
      account === null ||
      (last?.account === account &&
        last.measured === measured &&
        last.known === known &&
        last.given === given)
    ) {
      return;
    }
    let live = true;
    const land = (answer: PlanAnswer | null) => {
      if (live) {
        last = { account, measured, known, given, answer };
        setPlanned(last);
      }
    };
    const { outside, measured: additiveMeasured } = outsideOf(
      account,
      measured,
      known
    );
    void pageResearchPlanner()
      .ask({
        account,
        multiplier: outside,
        additiveMeasured,
        shapes,
        leftToPlayer: { lenses: lensesStay, shapes: shapesStay },
        hiddenPoints,
      })
      .then(land, (error: unknown) => {
        console.error("Failed to plan the Research layout:", error);
        land(null);
      });
    return () => {
      live = false;
    };
  }, [
    account,
    measured,
    known,
    shapes,
    given,
    lensesStay,
    shapesStay,
    hiddenPoints,
  ]);

  if (account === null) {
    return { kind: "none" };
  }
  if (
    planned?.account !== account ||
    planned.measured !== measured ||
    planned.known !== known ||
    planned.given !== given
  ) {
    return { kind: "planning" };
  }
  return planned.answer === null
    ? { kind: "failed" }
    : { kind: "ready", answer: planned.answer };
};
