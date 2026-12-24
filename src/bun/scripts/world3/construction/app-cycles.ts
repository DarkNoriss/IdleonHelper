import { join } from "node:path";
import { Utils } from "electrobun/bun";
import type { ConstructionCycleSummary } from "@/shared/construction/cycle-summary";
import { getViewRpc } from "../../../main-window";
import {
  createSessionStore,
  type SessionStore,
} from "../../_shared/session-store";
import { KEPT_CYCLE_SESSIONS } from "./past-cycles";

let store: SessionStore<ConstructionCycleSummary> | null = null;

/** The app's Construction Cycles, by Construction session, in
 *  `<userData>/construction/sessions`; each new one is pushed to the view. */
export const constructionCycles = (): SessionStore<ConstructionCycleSummary> =>
  (store ??= createSessionStore({
    dir: join(Utils.paths.userData, "construction", "sessions"),
    keep: KEPT_CYCLE_SESSIONS,
    onAdded: (added) => getViewRpc()?.send.constructionCycleAdded(added),
  }));
