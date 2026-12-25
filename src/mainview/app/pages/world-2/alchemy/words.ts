import { notateNumber } from "@/lib/notateNumber";
import type { BuyPlan, NotBought } from "@/shared/alchemy/bubble-buys";
import type { LeftOutBubble } from "@/shared/alchemy/bubble-order";
import { itemName } from "@/shared/alchemy/item-names";
import type { ParticlesBlockedBy } from "@/shared/alchemy/particle-upgrades";
import type { Liquids, PaidWith } from "./day-glance";
import type { DayState } from "./use-day";

/** What the closed row says. `isIdle` when there is nothing to do: it is then
 *  one line, with the reason. */
export type RowText = { now: string; more: string; isIdle: boolean };

export const idle = (now: string): RowText => ({
  now,
  more: "",
  isIdle: true,
});

export const PLANNING = "planning…";
export const UNKNOWN = "unknown";

/** What a row says while it has no plan. */
export const notPlanned = ({
  kind,
}: Exclude<DayState, { kind: "ready" }>): string =>
  kind === "planning" ? PLANNING : "they could not be planned";

/** "liquid 2" for the second, which is 1 in the plans. */
export const liquidName = (liquid: number): string => `liquid ${liquid + 1}`;

export const NOT_UNDONE = "a Prisma bubble cannot be undone";

export const joined = (parts: readonly string[], by = " · "): string =>
  parts.filter((part) => part !== "").join(by);

export const count = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** A planned level need not be whole: it counts the average of a chance. */
export const levelText = (level: number): string =>
  Number.isInteger(level)
    ? level.toLocaleString("en-US")
    : `about ${Math.floor(level).toLocaleString("en-US")}`;

/** Rounded down, so that it never shows a share that is not reached. */
export const shareText = (share: number): string =>
  `${(Math.floor(share * 1000) / 10).toFixed(1)}%`;

/** "x1.25"; a small growth keeps the digits that show it, and never reads as
 *  none. */
export const timesText = (gain: number): string => {
  if (gain <= 1) {
    return "x1";
  }
  return gain < 1.0001
    ? "under x1.0001"
    : `x${gain.toFixed(gain < 1.01 ? 4 : gain < 1.1 ? 3 : 2)}`;
};

/** What the player typed as a whole number; null when it is none. */
export const typedNumber = (text: string): number | null =>
  /^\d+$/.test(text.trim()) ? Number(text) : null;

export const liquidsText = (liquids: Liquids): string =>
  liquids
    .map(
      ({ liquid, amount }) => `${notateNumber(amount)} of liquid ${liquid + 1}`
    )
    .join(", ");

/** What several rows take of the liquids together. */
export const liquidsOf = (rows: readonly { liquids: Liquids }[]): Liquids =>
  [0, 1, 2, 3]
    .map((liquid) => ({
      liquid,
      amount: rows
        .flatMap(({ liquids }) => liquids)
        .filter((one) => one.liquid === liquid)
        .reduce((sum, { amount }) => sum + amount, 0),
    }))
    .filter(({ amount }) => amount > 0);

export const materialText = ({
  item,
  amount,
}: {
  item: string;
  amount: number;
}): string => `${notateNumber(amount)} ${itemName(item)}`;

export const paidText = (paid: PaidWith): string => {
  const liquids = liquidsText(paid.liquids);
  switch (paid.kind) {
    case "particles":
      return `a Particle upgrade: ${notateNumber(paid.particles)} particles, ${liquids}`;
    case "material":
      return `${materialText(paid)}, ${liquids}`;
    case "liquids":
      return liquids;
    case "unknown":
      return `particles or its material, the Save does not say which; ${liquids}`;
    default:
      return paid satisfies never;
  }
};

export const LEFT_OUT: Record<LeftOutBubble["why"], string> = {
  skipped: "skipped by you",
  notFound: "not found yet",
  noHighestValue: "its value has no limit to weigh, so only a goal upgrades it",
  unknownBubble: "the app does not know this Bubble yet",
  unknownLevel: "the Save does not say its level",
  placeholder: "no Bubble yet",
};

export const UNUSED: Record<ParticlesBlockedBy, string> = {
  tooFewParticles: "too few particles",
  tooLittleLiquid: "too little liquid",
  noOpenBubble: "no Bubble costs enough to take one",
  unknown: "the Save does not say enough to plan them",
};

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
