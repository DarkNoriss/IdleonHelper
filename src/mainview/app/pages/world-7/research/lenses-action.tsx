import type { ReactNode } from "react";
import { JOB_LABELS } from "@/shared/research/job-labels";
import type { LensPlanState } from "./use-lens-plan";

export const LENSES_LABEL = JOB_LABELS.lenses;

/** The button of the `lenses` mode, and its rule. The Script plans by the newest
 *  Save, so the button stays usable. */
export const LensesAction = ({
  plan,
  button,
}: {
  plan: LensPlanState;
  button: ReactNode;
}) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2.5 pl-[33px]">
    {button}
    <span className="min-w-[260px] flex-1 font-mono text-[10.5px] leading-[1.5] text-text-dim">
      {plan.kind === "ready" && plan.answer.lenses.moves === 0 && (
        <span className="block">
          nothing to do now: every Lens is in its place
        </span>
      )}
      it places the Lenses that earn the most over the next 7 days, for the Grid
      shapes as they lie. EXP per hour may be lower at first, while Optical
      Monocles collect Insight. It takes the active character to the World 7
      town, where it stays with AUTO off
    </span>
  </div>
);
