import type { ReactNode } from "react";
import type { ResearchBuy } from "@/types/scripts";
import type { LensPlanState } from "./use-lens-plan";
import { count } from "./words";

export const BUY_LABEL = "buy this list: a point cannot be taken back";

/** The button of the `buy` mode with the list it is given. It stays usable
 *  while its Run goes, also with an empty list. */
export type BuyButton = (list: readonly ResearchBuy[]) => ReactNode;

const whatItDoes = (plan: LensPlanState, levels: number): string => {
  if (plan.kind === "planning") {
    return "nothing to buy before the list is planned";
  }
  if (levels === 0) {
    return "nothing to buy now";
  }
  const points =
    plan.kind === "ready" && plan.answer.buys.points === null
      ? ", as far as the Research Points on screen go"
      : "";
  return `buys the ${count(levels, "level")} of this row in their order${points}, and nothing else, also when points have come in since. It stops when a point does not go where it should. It takes the active character to the World 7 town, where it stays with AUTO off`;
};

export const BuyAction = ({
  plan,
  button,
}: {
  plan: LensPlanState;
  button: BuyButton;
}) => {
  const list =
    plan.kind === "ready"
      ? plan.answer.buys.buys.map(({ square, level }) => ({ square, level }))
      : [];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2.5 pl-[33px]">
      {button(list)}
      <span className="min-w-[260px] flex-1 font-mono text-[10.5px] leading-[1.5] text-text-dim">
        {whatItDoes(plan, list.length)}
      </span>
    </div>
  );
};
