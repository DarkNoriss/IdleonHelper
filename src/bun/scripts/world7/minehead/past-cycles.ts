import {
  mineheadCycleLine,
  type MineheadCycleLine,
  type MineheadCycleSummary,
  MINEHEAD_CYCLES_SHOWN,
} from "@/shared/minehead/cycle-summary";
import type { SessionStore } from "../../_shared/session-store";

/** Each start of Minehead Auto is a Minehead session, and the gain is judged over 30 days
 *  (#548): about three starts a day for all of them. */
export const KEPT_MINEHEAD_SESSIONS = 120;

/** The last Minehead Cycles over all Minehead sessions, newest first. */
export const pastMineheadCycles = (
  store: Pick<SessionStore<MineheadCycleSummary>, "list" | "read">
): MineheadCycleLine[] => {
  const cycles: MineheadCycleLine[] = [];
  // Sessions do not overlap, and the newest comes first.
  for (const { id } of store.list()) {
    if (cycles.length >= MINEHEAD_CYCLES_SHOWN) {
      break;
    }
    cycles.push(
      ...store
        .read(id)
        .reverse()
        // Earlier builds kept single games in this folder
        .filter((cycle) => "before" in cycle)
        .map((cycle) => mineheadCycleLine(id, cycle))
    );
  }
  return cycles.slice(0, MINEHEAD_CYCLES_SHOWN);
};
