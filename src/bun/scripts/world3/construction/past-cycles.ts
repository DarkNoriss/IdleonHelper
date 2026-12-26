import {
  type ConstructionCycleSummary,
  type ConstructionSession,
  CYCLES_SHOWN,
  newestSessions,
} from "../../../../shared/construction/cycle-summary";
import type { SessionStore } from "../../_shared/session-store";

/** Each start of Construction Auto is a session, and the gain is counted over
 *  30 days (#479): four starts a day for all of them, and a Cog hunt. */
export const KEPT_CYCLE_SESSIONS = 150;

/** The last Construction Cycles over all sessions. */
export const pastSessions = (
  store: Pick<SessionStore<ConstructionCycleSummary>, "list" | "read">
): ConstructionSession[] => {
  const sessions: ConstructionSession[] = [];
  let found = 0;
  // Sessions do not overlap, and the newest comes first.
  for (const { id } of store.list()) {
    if (found >= CYCLES_SHOWN) {
      break;
    }
    const cycles = store.read(id);
    found += cycles.length;
    sessions.push({ sessionId: id, cycles });
  }
  return newestSessions(sessions);
};
