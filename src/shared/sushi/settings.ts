import type { SushiSettings } from "@/types/scripts";
import { COOK_RATE_BUDGET } from "./optimizer";

/**
 * The Sushi settings' one default rule (`SushiSettings`): each switch is on
 * unless the player turned it off.
 */
export const settingOn = (flag: boolean | undefined): boolean => flag !== false;

/**
 * The Cook rate budget the settings give (#267): null, no budget, unless the
 * limited mode is on; then the player's budget, 120 Cooks an hour by default.
 */
export const cookRateBudgetOf = (settings: SushiSettings): number | null =>
  settings.limitGameWindow === true
    ? settings.cookRateBudget !== undefined &&
      Number.isFinite(settings.cookRateBudget) &&
      settings.cookRateBudget > 0
      ? settings.cookRateBudget
      : COOK_RATE_BUDGET
    : null;
