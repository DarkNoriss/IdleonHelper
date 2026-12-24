// Research after a Game restart (#457, #461): the common part, with the
// Research screen seen closed before the way home.

import {
  type AfterRestartDeps,
  createAfterRestart as createCommon,
  type RunDeps,
} from "../../_shared/away/after-restart";
import type { BackFromBefore } from "../../_shared/away/way-home";
import { savedOf } from "./research-now";
import { clearingResearch } from "./research-screen";

export const createAfterRestart = (deps: Omit<AfterRestartDeps, "savedOf">) => {
  const common = createCommon({ ...deps, savedOf });
  return {
    ...common,
    beforeMode: (
      itemId: string,
      run: RunDeps
    ): Promise<BackFromBefore | null> =>
      common.beforeMode(itemId, clearingResearch(run)),
  } as const;
};
