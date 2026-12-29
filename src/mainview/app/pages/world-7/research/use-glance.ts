// The Research page's glance, kept off the render (ADR 0014): the page paints
// at once and the glance lands when the worker answers.
import { useEffect, useSyncExternalStore } from "react";
import {
  createGlanceKeeper,
  type GlanceState,
  glanceStateFor,
} from "./glance-keeper";
import { pageGlanceReader } from "./glance-off-thread";

export type { GlanceState };

/** The app's one keeper; its worker starts with the first Save. */
const keeper = createGlanceKeeper(pageGlanceReader);

/** `isKept`: the Save is one kept from before, not the server's. */
export const useGlance = (rawJson: string, isKept: boolean): GlanceState => {
  const read = useSyncExternalStore(keeper.subscribe, keeper.last, keeper.last);
  useEffect(() => keeper.want(rawJson, isKept), [rawJson, isKept]);
  useEffect(() => keeper.leave, []);
  return glanceStateFor(read, rawJson, isKept);
};
