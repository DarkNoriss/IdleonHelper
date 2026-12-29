// The way of a Run to the Sushi Station (ADR 0111, 0118): the travel helper
// brings the character to the World 7 town, the work is done there, and the
// station is closed. The character stays in the town.

import { townOf } from "../../../../shared/world-map/maps";
import { isCancellation } from "../../../game/protocol";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { goToTownOf, lookingAgain } from "../../_shared/away/arrive";
import {
  type AwayDeps,
  endsHere,
  goAway,
  whereaboutsNow,
} from "../../_shared/away/go-away";
import type { OnExit } from "../../define-script";
import { createStationCleanups } from "./station-cleanups";

export const STATION_TOWN = townOf(7);

export type AtStationDeps = AwayDeps &
  Parameters<typeof whereaboutsNow>[0] & {
    onExit: OnExit;
    /** Waits for a Save of a restarted game; false when none came. */
    hasNewSave: () => Promise<boolean>;
    /** Throws while an unfinished Minehead game stands (ADR 0075). */
    noGameStands: () => Promise<void>;
  };

/**
 * Does `work` in the World 7 town and closes the station. The work's exit
 * cleanups click on the open station, so they run before it is closed. What
 * the work throws is thrown again; so is why there is no trip, with nothing
 * done.
 */
export const atStation = async (
  deps: AtStationDeps,
  work: (onExit: OnExit) => Promise<void>
): Promise<void> => {
  if (!(await deps.hasNewSave())) {
    throw new Error("no Save came since the game is back");
  }
  await deps.noGameStands();
  const { onExit, runNow } = createStationCleanups(
    deps.game,
    deps.log,
    deps.onExit
  );
  await goAway(deps, { whereabouts: whereaboutsNow(deps) }, async (away) => {
    await goToTownOf(
      lookingAgain(away, deps.log),
      deps.log,
      STATION_TOWN,
      "the Sushi Station"
    );
    // The player can have started a game since.
    await deps.noGameStands();
    try {
      await work(onExit);
    } catch (error) {
      if (isCancellation(error)) {
        // The backend's own cancellation too is a stop to `goAway`.
        throw new OperationCancelledError();
      }
      if (!endsHere(error)) {
        await runNow();
      }
      throw error;
    }
    await runNow();
  });
};
