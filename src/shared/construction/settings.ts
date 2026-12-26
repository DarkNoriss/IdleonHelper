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
  /** The Cog hunt may play by itself (ADR 0083). What that changes for
   *  Construction Auto: `isJewelCogsOnly`. */
  hunt: boolean;
};

export const CONSTRUCTION_DEFAULTS: ConstructionSettings = {
  goal: "auto",
  switches: ALL_JOBS,
  hunt: true,
};

/** Whether the Daily plan plays the Cog hunt. True is the switch-over of ADR
 *  0083: the hunt then brings the Ulti Cogs, and Construction Auto stops. */
const DAILY_PLAN_PLAYS_HUNT: boolean = false;

/** Whether Construction Auto collects Jewel Cogs only and leaves the other free
 *  Spare places empty, also while no hunt is on. While one is on it collects
 *  nothing: that is then the hunt's. */
export const isJewelCogsOnly = ({
  hunt,
}: Pick<ConstructionSettings, "hunt">): boolean =>
  DAILY_PLAN_PLAYS_HUNT && hunt;

/** Settings kept by an older version, or none, with what they lack. */
export const settingsOf = (
  stored?: Partial<ConstructionSettings>
): ConstructionSettings => ({
  ...CONSTRUCTION_DEFAULTS,
  ...stored,
  switches: { ...ALL_JOBS, ...stored?.switches },
});
