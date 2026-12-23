import { join } from "node:path";
import { Utils } from "electrobun/bun";
import type { CycleSummary } from "@/shared/sushi/cycle-summary";
import { getViewRpc } from "../../../main-window";
import {
  createSessionStore,
  type SessionStore,
} from "../../_shared/session-store";

let store: SessionStore<CycleSummary> | null = null;

/**
 * The app's Auto sessions in `<userData>/sushi/sessions`; each new Cycle
 * summary is pushed to the view as it lands.
 */
export const sushiSessions = (): SessionStore<CycleSummary> => {
  store ??= createSessionStore({
    dir: join(Utils.paths.userData, "sushi", "sessions"),
    onAdded: (added) => getViewRpc()?.send.sushiCycleSummary(added),
  });
  return store;
};
