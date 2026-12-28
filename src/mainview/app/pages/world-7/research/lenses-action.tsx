import type { ReactNode } from "react";
import type { LensPlanState } from "./use-lens-plan";

export const LENSES_LABEL = "place the Lenses once";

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
          nothing to do now: by its rule every Lens stays
        </span>
      )}
      its rule: today's EXP per hour never drops, and only the Optical Monocles
      are placed for later. It takes the active character to the World 7 town,
      where it stays with AUTO off
    </span>
  </div>
);
