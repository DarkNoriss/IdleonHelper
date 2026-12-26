/** What goes into the Cap and Rate levels, and why nothing does, as the player
 *  reads it on the page and in the log. */
import type {
  LiquidUpgrade,
  OverflowPlan,
  planStoredLevels,
} from "./liquid-jobs";

export const LIQUID_UPGRADE: Record<LiquidUpgrade, string> = {
  cap: "Cap",
  rate: "Rate",
};

export const STORED_BECAUSE: Record<
  NonNullable<ReturnType<typeof planStoredLevels>["because"]>,
  string
> = {
  noneStored: "no stored progress to turn into levels",
  unread: "the Save does not say all the stored progress",
};

export const OVERFLOW_BECAUSE: Record<
  NonNullable<OverflowPlan["because"]>,
  string
> = {
  equinoxTakesIt: "the Equinox upgrade takes what would run over",
  nothingRunsOver: "nothing would run over",
  capUnread:
    "whether one runs over is unknown, as the Save does not hold the whole cap",
  equinoxUnread:
    "whether one runs over is left alone, as the Save does not say the Equinox upgrade",
};
