/** Why Particle upgrades stay unused, as the player reads it in the log and in
 *  the summary of an Alchemy Cycle. */
import type { ParticlePlan } from "./particle-upgrades";

const WHY_UNUSED: Record<
  NonNullable<ParticlePlan["unused"]>["because"],
  string
> = {
  tooFewParticles: "too few particles",
  tooLittleLiquid: "too little liquid",
  noOpenBubble: "no Bubble of the order is dear enough",
  unknown: "the Save does not say enough to pay for one",
};

export const unusedText = ({
  count,
  because,
  shortLiquids,
}: NonNullable<ParticlePlan["unused"]>): string =>
  `${count} Particle upgrade${count === 1 ? "" : "s"} ${count === 1 ? "stays" : "stay"} unused: ${WHY_UNUSED[because]}${
    because === "tooLittleLiquid"
      ? ` (${shortLiquids.map((one) => `liquid ${one + 1}`).join(", ")})`
      : ""
  }`;
