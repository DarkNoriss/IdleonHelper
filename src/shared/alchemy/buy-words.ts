/** Why no more normal upgrades are bought, as the player reads it on the page
 *  and in the log. */
import type { BuyPlan, NotBought } from "./bubble-buys";

export const STOPPED: Record<NonNullable<BuyPlan["stopped"]>, string> = {
  noLiquid3: "liquid 3 is not open yet, and Bargain Tags need it",
  liquidForParticles:
    "liquids 2 and 3 are kept for the next day's Particle upgrades",
  unknown: "the Save does not say enough to plan them",
};

export const NOT_BOUGHT: Record<NotBought, string> = {
  highEnough: "close enough to the highest value",
  particlesOnly: "100M or more even at 90% off, so by Particle upgrades only",
  tooDearForGood: "too dear even at 90% off, and closed to Particle upgrades",
  tooLittleMaterial: "too little of the material",
  stackNotCounted: "open the storage once, so that the game counts the stack",
  keptForVial: "the material is kept for a Vial",
  tooMuchOfHeld: "one upgrade would take too much of what is held",
  tooLittleLiquid: "too little liquid",
  liquidForParticles: "the liquid is kept for Particle upgrades",
  unknown: "the Save does not say enough",
};
