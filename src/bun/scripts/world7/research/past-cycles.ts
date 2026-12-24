import {
  CYCLES_SHOWN,
  cycleLine,
  type ResearchCycleLine,
  type ResearchCycleSummary,
} from "../../../../shared/research/cycle-summary";
import type { SessionStore } from "../../_shared/session-store";

/** Each start of the app is a session, and the gain is counted over 720 paid
 *  hours, 34 to 40 days (#422): about three starts a day for all of them. */
export const KEPT_CYCLE_SESSIONS = 120;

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
