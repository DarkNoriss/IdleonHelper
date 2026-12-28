import type { ReactNode } from "react";
import type { ResearchGlance } from "./glance";
import type { LensPlanState } from "./use-lens-plan";

export const SHAPES_LABEL = "place the Grid shapes once";

/** Why a Run would do nothing now; null when it may do something, or the page
 *  cannot tell: the row's plan is for other Lenses than the Run's. */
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
  const { invest, shapes: planned, additiveMeasured } = plan.answer;
  return invest.moves === 0 && planned.moves.length === 0 && additiveMeasured
    ? "nothing to do now: every Grid shape is in its place. A Run would at most look at the rate"
    : null;
};

/** The button of the one-use `shapes` mode, and how its plan differs from
 *  the row's. */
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
        it plans for the Lenses as they lie now; the row counts with those of
        Research Auto. Once per app start it may also move one Grid shape away
        and back, to measure the Additive part of the Research multiplier. It
        takes the active character to the World 7 town, where it stays with AUTO
        off
      </span>
    </div>
  );
};
