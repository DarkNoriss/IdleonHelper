import type { SushiSettings } from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import { COOK_RATE_BUDGET } from "./optimizer";

/**
 * The Sushi settings' one default rule (`SushiSettings`): each switch is on
 * unless the player turned it off.
 */
export const settingOn = (flag: boolean | undefined): boolean => flag !== false;

/** A Cook rate budget as typed: a positive number, else 120 Cooks an hour. */
export const validCookRateBudget = (budget: number | undefined): number =>
  budget !== undefined && Number.isFinite(budget) && budget > 0
    ? budget
    : COOK_RATE_BUDGET;

/**
 * The Cook rate budget the settings give (#267): null, no budget, unless the
 * limited mode is on; then the player's budget, 120 Cooks an hour by default.
 */
export const cookRateBudgetOf = (settings: SushiSettings): number | null =>
  settings.limitGameWindow === true
    ? validCookRateBudget(settings.cookRateBudget)
    : null;

/**
 * The station with the settings' Cook rate budget (#267): every forecast
 * built from it counts the same Cook tier.
 */
export const withCookRateBudget = (
  station: SushiStationData,
  settings: SushiSettings
): SushiStationData => ({
  ...station,
  cookRateBudget: cookRateBudgetOf(settings),
});
