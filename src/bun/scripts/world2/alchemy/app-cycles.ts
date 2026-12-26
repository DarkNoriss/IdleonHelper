import { join } from "node:path";
import { Utils } from "electrobun/bun";
import type { AlchemyCycleSummary } from "@/shared/alchemy/cycle-summary";
import { getViewRpc } from "../../../main-window";
import {
  createSessionStore,
  type SessionStore,
} from "../../_shared/session-store";

let store: SessionStore<AlchemyCycleSummary> | null = null;

/** The app's Alchemy Cycles, by Alchemy session, in
 *  `<userData>/alchemy/sessions`; each new one is pushed to the view. */
export const alchemyCycles = (): SessionStore<AlchemyCycleSummary> =>
  (store ??= createSessionStore({
    dir: join(Utils.paths.userData, "alchemy", "sessions"),
    onAdded: (added) => getViewRpc()?.send.alchemyCycleAdded(added),
  }));
