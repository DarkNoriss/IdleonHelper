import type { ReactNode } from "react";
import { JOB_LABELS } from "@/shared/research/job-labels";
import type { LensPlanState } from "./use-lens-plan";
import { count } from "./words";

export const BUY_LABEL = JOB_LABELS.buy;

const whatItDoes = (plan: LensPlanState, levels: number): string => {
  if (plan.kind === "planning") {
    return "planning what it would buy by this Save. The Script plans the list itself";
  }
  if (levels === 0) {
    return "nothing to buy by this Save. The Script looks at the Research Points on screen";
  }
  return `by this Save it would buy the ${count(levels, "level")} of this row in their order. The Script plans the list again, from the Research Points on screen, and buys that and nothing else. It stops when a point does not go where it should. It takes the active character to the World 7 town, where it stays with AUTO off`;
};

export const BuyAction = ({
  plan,
  button,
}: {
  plan: LensPlanState;
  button: ReactNode;
}) => {
  const levels = plan.kind === "ready" ? plan.answer.buys.buys.length : 0;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2.5 pl-[33px]">
      {button}
      <span className="min-w-[260px] flex-1 font-mono text-[10.5px] leading-[1.5] text-text-dim">
        {whatItDoes(plan, levels)}
      </span>
    </div>
  );
};
