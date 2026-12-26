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
  tooLittleFree:
    "stored progress pays for levels, but the other jobs leave too little liquid for a click",
  freeUnread:
    "stored progress pays for levels, but how much liquid the other jobs leave is not known",
  unread: "the Save does not say all the stored progress",
};

export const TOO_COARSE =
  "the game shows this amount too coarsely to see what a click takes";

export const OVERFLOW_BECAUSE: Record<
  NonNullable<OverflowPlan["because"]>,
  string
> = {
  equinoxTakesIt: "the Equinox upgrade takes what would run over",
  switchedOff:
    "liquid that would run over is left alone, as that is switched off",
  nothingRunsOver: "nothing would run over",
  capUnread:
    "whether one runs over is unknown, as the Save does not hold the whole cap",
  equinoxUnread:
    "whether one runs over is left alone, as the Save does not say the Equinox upgrade",
};
