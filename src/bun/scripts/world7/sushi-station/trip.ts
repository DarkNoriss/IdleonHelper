// The way of a Run to the World 7 town (#740, ADR 0111): there only when the
// character is not there already, and no way back. The same go-away as that of
// Research and Minehead.

import {
  type AwayDeps,
  goAway,
  whereaboutsNow,
} from "../../_shared/away/go-away";

/** Plays the work in the World 7 town and closes the station; the character
 *  stays there. What the work throws is thrown again; so is why there is no
 *  trip, with nothing played. */
export type CycleTrip = (work: () => Promise<void>) => Promise<void>;

export type CycleTripDeps = AwayDeps &
  Parameters<typeof whereaboutsNow>[0] & {
    /** Waits for a Save of a restarted game; false when none came. */
    hasNewSave: () => Promise<boolean>;
  };

export const createCycleTrip =
  (deps: CycleTripDeps): CycleTrip =>
  async (work) => {
    if (!(await deps.hasNewSave())) {
      throw new Error("no Save came since the game is back");
    }
    await goAway(
      deps,
      { whereabouts: whereaboutsNow(deps) },
      async ({ goToTown }) => {
        await goToTown();
        await work();
      }
    );
  };
