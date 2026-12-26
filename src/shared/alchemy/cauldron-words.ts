/** What a cauldron's bars go into and why they do not, as the player reads it on
 *  the page and in the log. */
import { CAULDRON_ORDER } from "../../types/alchemy";
import { CAULDRON_NAMES } from "./bubble-labels";
import { type CauldronPlan, HIGHEST_BOOST } from "./cauldron-jobs";

export const BREW_NEXT: Record<NonNullable<CauldronPlan["next"]>, string> = {
  newBubble: "a new Bubble",
  speed: "Boost Speed",
  luck: "Boost Luck",
  cost: "Boost Cost",
  extra: "Boost Extra",
};

export const cauldronName = (cauldron: number): string =>
  CAULDRON_NAMES[CAULDRON_ORDER[cauldron]!];

/** Why no cauldron has anything to spend. */
export const whyNoBar = (cauldrons: readonly CauldronPlan[]): string =>
  cauldrons.every(({ state }) => state === "done")
    ? `every Bubble is found, and every Boost is at ${HIGHEST_BOOST}`
    : cauldrons.some(({ state }) => state === "unknown")
      ? "the Save does not say enough of every cauldron"
      : "no cauldron has a full bar yet";
