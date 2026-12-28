import type { ReactNode } from "react";
import { JOB_LABELS } from "@/shared/research/job-labels";
import type { ResearchGlance } from "./glance";
import type { LensPlanState } from "./use-lens-plan";

export const SHAPES_LABEL = JOB_LABELS.shapes;

/** Why a Run would do nothing now; null when it may do something, or the page
 *  cannot tell. */
const nothingText = (
  { shapes }: ResearchGlance,
  plan: LensPlanState
): string | null => {
  if (shapes.length === 0) {
    return "nothing to do now: no Grid shape is owned yet";
  }
  if (plan.kind !== "ready") {
    return null;
  }
  return plan.answer.shapes.moves.length === 0
    ? "nothing to do now: every Grid shape is in its place"
    : null;
};

/** The button of the `shapes` mode, and what it does. */
export const ShapesAction = ({
  glance,
  plan,
  button,
}: {
  glance: ResearchGlance;
  plan: LensPlanState;
  button: ReactNode;
}) => {
  const nothing = nothingText(glance, plan);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2.5 pl-[33px]">
      {button}
      <span className="min-w-[260px] flex-1 font-mono text-[10.5px] leading-[1.5] text-text-dim">
        {nothing !== null && <span className="block">{nothing}</span>}
        it places the Grid shapes that earn the most over the next 7 days, for
        the Lenses as they lie now. When one has to move, it first moves one
        away and back, to check the rates after each move by. It takes the
        active character to the World 7 town, where it stays with AUTO off
      </span>
    </div>
  );
};
