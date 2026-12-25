import { join } from "node:path";
import { Utils } from "electrobun/bun";
import {
  mineheadCycleLine,
  type MineheadCycleSummary,
} from "@/shared/minehead/cycle-summary";
import { getViewRpc } from "../../../main-window";
import {
  createSessionStore,
  type SessionStore,
} from "../../_shared/session-store";
import { KEPT_MINEHEAD_SESSIONS } from "./past-cycles";

let store: SessionStore<MineheadCycleSummary> | null = null;

/** The app's Minehead Cycles, by Minehead session, in
 *  `<userData>/minehead/sessions`; each new one is pushed to the view. */
export const mineheadCycles = (): SessionStore<MineheadCycleSummary> =>
  (store ??= createSessionStore({
    dir: join(Utils.paths.userData, "minehead", "sessions"),
    keep: KEPT_MINEHEAD_SESSIONS,
    onAdded: ({ sessionId, summary }) =>
      getViewRpc()?.send.mineheadCycleAdded(
        mineheadCycleLine(sessionId, summary)
      ),
  }));
