// The button of the `buy` mode (#570) with what it would do now. It takes the
// list exactly as the row shows it.
import type { ReactNode } from "react";
import type { MineheadBuy } from "@/types/scripts";
import type { ShownPlan } from "./use-plan";

/** Given no list there is nothing to start; a Run in progress can still be
 *  stopped with it. */
export type BuyButton = (list: readonly MineheadBuy[] | null) => ReactNode;

/** What the row knows beside the plan. */
export type BuyProps = {
  button: BuyButton;
  /** The Script buys nothing since the Hits of a game did not fit the rules. */
  isStopped: boolean;
};

const STOPPED =
  "The app buys nothing now: the Hits of a game did not fit its rules, so its plan may be wrong";
const CANNOT_BE_UNDONE =
  "Buys the list below and nothing else, in the game. A buy cannot be undone";

export const BuyAction = ({
  button,
  isStopped,
  shown: { plan, older },
}: BuyProps & { shown: ShownPlan }) => {
  const { buys } = plan;
  const list =
    buys.kind === "ready" && !older && !isStopped
      ? buys.answer.buys.map(({ upgrade, level, cost }) => ({
          upgrade,
          level,
          cost,
        }))
      : [];
  const isOffered = list.length > 0;
  return (
    <div className="flex flex-wrap items-center gap-3" data-buy-action>
      {button(isOffered ? list : null)}
      {isStopped ? (
        <span className="text-amber">{STOPPED}</span>
      ) : (
        isOffered && <span>{CANNOT_BE_UNDONE}</span>
      )}
    </div>
  );
};
