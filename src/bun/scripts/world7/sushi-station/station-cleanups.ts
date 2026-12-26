// The exit cleanups of a mode that makes a trip: they click on the open
// station, so they run before it is closed. At the Run's end the character is
// on its own map (#740, #753).

import { errorMessage } from "@/shared/error-message";
import type { Game } from "../../../game/game";
import { isCancellation } from "../../../game/protocol";
import type { ExitCleanup, OnExit } from "../../define-script";
import type { StationLog } from "./station";

/** An `onExit` whose cleanups can also be run now; those left over run at the
 *  Run's end, as ever. */
export const createStationCleanups = (
  game: Game,
  log: StationLog,
  onExit: OnExit
) => {
  /** The cleanups still to run. */
  const cleanups = new Set<{ cleanup: ExitCleanup; remove: () => void }>();
  return {
    onExit: ((cleanup) => {
      const removeFromRun = onExit(cleanup);
      const kept = {
        cleanup,
        remove: () => {
          cleanups.delete(kept);
          removeFromRun();
        },
      };
      cleanups.add(kept);
      return kept.remove;
    }) satisfies OnExit,
    /** Runs them while the station is still open. */
    runNow: async (): Promise<void> => {
      for (const { cleanup, remove } of cleanups) {
        try {
          await cleanup(game);
        } catch (error) {
          if (isCancellation(error)) {
            throw error;
          }
          log("warn", `an exit cleanup failed — ${errorMessage(error)}`);
        }
        remove();
      }
    },
  } as const;
};
