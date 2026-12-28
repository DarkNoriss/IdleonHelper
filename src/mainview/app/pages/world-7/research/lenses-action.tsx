import type { ReactNode } from "react";
import type { LensPlanState } from "./use-lens-plan";

export const LENSES_LABEL = "place the Lenses once";

/** The button of the one-use `lenses` mode, and how its rule differs from
 *  Research Auto's, whose plan the row shows. The Script plans by the newest
 *  Save, so the button stays usable. */
export const LensesAction = ({
  plan,
  button,
  isInvesting = false,
}: {
  plan: LensPlanState;
  /** Whether Research Auto's Lenses earn less now, for more later. */
  isInvesting?: boolean;
  button: ReactNode;
}) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2.5 pl-[33px]">
    {button}
    <span className="min-w-[260px] flex-1 font-mono text-[10.5px] leading-[1.5] text-text-dim">
      {plan.kind === "ready" && plan.answer.once.moves === 0 && (
        <span className="block">
          nothing to do now: by its rule every Lens stays
        </span>
      )}
      {isInvesting && (
        <span className="block text-warn">
          an investment is running: pressing this ends it, and Research Auto
          starts one again with its next plan
        </span>
      )}
      its rule is not Research Auto's: today's EXP per hour never drops, and
      only the Optical Monocles are placed for later. Research Auto places every
      Lens for the next 30 days, which can cost EXP at first; pressing this ends
      that until its next plan. It takes the active character to the World 7
      town, where it stays with AUTO off
    </span>
  </div>
);
