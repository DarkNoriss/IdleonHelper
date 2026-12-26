// What the Alchemy Script saw in the game, over the Save.
import { newestCount } from "@/shared/save-lag";
import type { AlchemyData } from "@/types/alchemy";
import type { AlchemyPriceOff, CountSeen } from "@/types/scripts";

const DAY_MS = 24 * 3_600_000;

/** The same object while nothing newer was seen: the day is planned by it. */
export const withUpgradesSeen = (
  alchemy: AlchemyData,
  savedAt: number | null,
  seen: CountSeen | null
): AlchemyData => {
  const left = newestCount(seen, {
    left: alchemy.particleUpgradesLeft,
    at: savedAt,
  });
  return left === alchemy.particleUpgradesLeft
    ? alchemy
    : { ...alchemy, particleUpgradesLeft: left };
};

/** Without those of a Game day before that of the Save. `resetAt` is any daily
 *  reset, by our clock; without it all of them stay. */
export const offToday = (
  off: readonly AlchemyPriceOff[],
  savedAt: number | null,
  resetAt: number | null
): readonly AlchemyPriceOff[] => {
  if (savedAt === null || resetAt === null) {
    return off;
  }
  const dayOf = (at: number) => Math.floor((at - resetAt) / DAY_MS);
  return off.filter(({ at }) => dayOf(at) >= dayOf(savedAt));
};
