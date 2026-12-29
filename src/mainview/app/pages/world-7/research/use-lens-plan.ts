// The plans for the Lenses, the Grid shapes and the buys, kept off the render
// (ADR 0014): the page paints today's
// layout at once and the plan lands when the worker answers.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { ResearchAccount } from "@/shared/research/rules";
import type { GridShape } from "@/types/research";
import {
  createPlanKeeper,
  type LensPlanState,
  planStateFor,
} from "./plan-keeper";
import { pageResearchPlanner } from "./plan-off-thread";

export type { LensPlanState };

/** The app's one keeper; its worker starts with the first plan. */
const keeper = createPlanKeeper((ask, signal) =>
  pageResearchPlanner().ask(ask, signal)
);

export const useLensPlan = (
  account: ResearchAccount | null,
  /** Where the Grid shapes lie in the Save that `account` is of. */
  shapes: readonly GridShape[],
  /** Research Points that the screen shows and the Save does not explain. */
  hiddenPoints: number | null
): LensPlanState => {
  const ask = useMemo(
    () => account && { account, shapes, hiddenPoints },
    [account, shapes, hiddenPoints]
  );
  const planned = useSyncExternalStore(
    keeper.subscribe,
    keeper.last,
    keeper.last
  );
  useEffect(() => keeper.want(ask), [ask]);
  useEffect(() => () => keeper.want(null), []);
  return useMemo(() => planStateFor(planned, ask), [planned, ask]);
};
