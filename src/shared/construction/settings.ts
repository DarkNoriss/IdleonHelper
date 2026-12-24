/** What the player sets for Construction (#476). The page keeps it over a
 *  restart and gives it to the Script with its mode, as the other two Autos
 *  have it. */
import type { CogBoardGoal } from "./goal";

export type ConstructionSettings = {
  /** For the Cog board of the plan the page shows, too. */
  goal: CogBoardGoal;
};

export const CONSTRUCTION_DEFAULTS: ConstructionSettings = { goal: "auto" };
