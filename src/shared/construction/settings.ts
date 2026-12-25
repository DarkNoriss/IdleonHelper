/** What the player sets for Construction (#476). The page keeps it over a
 *  restart and gives it to the Script with its mode, as the other two Autos
 *  have it. */
import { ALL_JOBS, type ConstructionSwitches } from "./due";
import type { CogBoardGoal } from "./goal";

export type ConstructionSettings = {
  /** Which jobs Construction Auto does. */
  switches: ConstructionSwitches;
  /** For the Cog board of the plan the page shows, too. */
  goal: CogBoardGoal;
  /** The Cog hunt may play by itself, and Construction Auto collects Jewel
   *  Cogs only (ADR 0083). Off when left out. */
  hunt?: boolean;
};

export const CONSTRUCTION_DEFAULTS: ConstructionSettings = {
  goal: "auto",
  switches: ALL_JOBS,
};

/** Settings kept by an older version, or none, with what they lack. */
export const settingsOf = (
  stored?: Partial<ConstructionSettings>
): ConstructionSettings => ({
  ...CONSTRUCTION_DEFAULTS,
  ...stored,
  switches: { ...ALL_JOBS, ...stored?.switches },
});
