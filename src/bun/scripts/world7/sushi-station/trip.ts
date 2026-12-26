// The way of a Cycle to the World 7 town and back (#740, ADR 0115): the
// character ends on its own map with AUTO as it was, by the same go-away as
// Research and Minehead.

import { type AwayDeps, goAway } from "../../_shared/away/go-away";
import {
  beforeTrip,
  type BeforeTripDeps,
  type JourneyDeps,
  journeyOf,
} from "../../_shared/away/journey";
import type { BackFromBefore } from "../../_shared/away/way-home";

/** Plays the work in the World 7 town and brings the character back. What the
 *  work throws is thrown again; so is why there is no trip, with nothing
 *  played. */
export type CycleTrip = (work: () => Promise<void>) => Promise<void>;

/** Another Auto has the character off its map: nothing was sent, and nothing
 *  went wrong. */
export class CharacterIsAway extends Error {
  constructor(why: string) {
    super(why);
    this.name = "CharacterIsAway";
  }
}

/** What the log adds when a Run stops with the character off its map. */
export const WAY_HOME_TEXT =
  '"home" on the Sushi Station page brings it back, and so does the next Cycle';

export type CycleTripDeps = Omit<AwayDeps, keyof BackFromBefore> &
  JourneyDeps &
  BeforeTripDeps & {
    /** Why this character is not this Script's to move: another one has it off
     *  its map. null when it is. */
    awayFor: (character: number) => string | null;
  };

export const createCycleTrip =
  (deps: CycleTripDeps): CycleTrip =>
  async (work) => {
    const back = await beforeTrip(deps);
    if (back === null) {
      throw new Error("no Save came since the game is back");
    }
    const journey = journeyOf(deps, back, () => null);
    if (typeof journey === "string") {
      throw new Error(journey);
    }
    journey.left = () => WAY_HOME_TEXT;
    const away = deps.awayFor(journey.character);
    if (away !== null) {
      throw new CharacterIsAway(away);
    }
    const stays = await goAway(
      { ...deps, ...back },
      journey,
      async ({ goToTown }) => {
        await goToTown();
        await work();
      }
    );
    if (stays !== null) {
      throw new Error(stays);
    }
  };
