import { join } from "node:path";
import { Utils } from "electrobun/bun";
import {
  cycleLine,
  type ResearchCycleSummary,
} from "@/shared/research/cycle-summary";
import { getViewRpc } from "../../../main-window";
import {
  createSessionStore,
  type SessionStore,
} from "../../_shared/session-store";
import { KEPT_CYCLE_SESSIONS } from "./past-cycles";

let store: SessionStore<ResearchCycleSummary> | null = null;

/** The app's Research Cycles, by Research session, in
 *  `<userData>/research/sessions`; each new one is pushed to the view. */
export const researchCycles = (): SessionStore<ResearchCycleSummary> =>
  (store ??= createSessionStore({
    dir: join(Utils.paths.userData, "research", "sessions"),
    keep: KEPT_CYCLE_SESSIONS,
    onAdded: ({ summary }) =>
      getViewRpc()?.send.researchCycleAdded(cycleLine(summary)),
  }));
