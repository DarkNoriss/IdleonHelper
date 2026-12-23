import {
  CYCLES_SHOWN,
  cycleLine,
  type ResearchCycleLine,
  type ResearchCycleSummary,
} from "../../../../shared/research/cycle-summary";
import type { SessionStore } from "../../_shared/session-store";

/** As many as the page lists Cycles: each start of the app is a session. */
export const KEPT_CYCLE_SESSIONS = CYCLES_SHOWN;

/** The last Research Cycles over all sessions, newest first. */
export const pastCycles = (
  store: Pick<SessionStore<ResearchCycleSummary>, "list" | "read">
): ResearchCycleLine[] => {
  const cycles: ResearchCycleSummary[] = [];
  // Sessions do not overlap, and the newest comes first.
  for (const { id } of store.list()) {
    if (cycles.length >= CYCLES_SHOWN) {
      break;
    }
    cycles.push(...store.read(id).reverse());
  }
  return cycles.slice(0, CYCLES_SHOWN).map(cycleLine);
};
