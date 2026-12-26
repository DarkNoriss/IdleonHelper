import {
  type AlchemyCycleSummary,
  type AlchemySession,
  CYCLES_SHOWN,
  newestSessions,
} from "../../../../shared/alchemy/cycle-summary";
import type { SessionStore } from "../../_shared/session-store";

/** The last Alchemy Cycles over all sessions. */
export const pastSessions = (
  store: Pick<SessionStore<AlchemyCycleSummary>, "list" | "read">
): AlchemySession[] => {
  const sessions: AlchemySession[] = [];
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
