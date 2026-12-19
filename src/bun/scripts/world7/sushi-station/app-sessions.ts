import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { getViewRpc } from "../../../main-window";
import { createSessionStore, type SessionStore } from "./session-store";

let store: SessionStore | null = null;

/**
 * The app's Auto sessions in `<userData>/sushi/sessions`; each new Cycle
 * summary is pushed to the view as it lands.
 */
export const sushiSessions = (): SessionStore => {
  store ??= createSessionStore({
    dir: join(Utils.paths.userData, "sushi", "sessions"),
    onAdded: (added) => getViewRpc()?.send.sushiCycleSummary(added),
  });
  return store;
};
