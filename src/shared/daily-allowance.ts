// What the game lets the player do only so many times a day, on plain data:
// for the dashboard's tiles and for a Script that plays the day's jobs.
import type { CountSeen, JewelCogsSeen, ScriptMap } from "@/types/scripts";
import type { ParticlesBlockedBy } from "./alchemy/particle-upgrades";
import { OPPONENTS } from "./minehead/tables";
import { newestCount } from "./save-lag";
import type { ShakerKind } from "./sushi/shakers";

/** Something that is lost at the daily reset when it is not used. */
export type DailyAllowance = {
  allowance: "gemBossKills" | "particleUpgrades" | "jewelCogs" | "minehead";
  /** By the Save, but for daily tries seen since. It stands until a newer Save, also past `lostAt`: the game's
   *  clock can be hours behind ours. */
  left: number;
  /** How many the account has a day, by the Save, for a tile that says how many
   *  of them were used. */
  aDay?: number | null;
  /** What stops the player from using what is left. "unknown" when that cannot
   *  be told: the Save does not say it, or, for Particle upgrades, it is still
   *  being worked out (`withParticlesBlocked`). */
  blockedBy: "tooFewWaiting" | "noFreeSparePlace" | ParticlesBlockedBy | null;
  /** About when the rest is lost, by our clock in ms. */
  lostAt: number | null;
  /** The page it opens, one of the view's page ids. */
  page:
    | "general/boss-farmer"
    | "world2/alchemy"
    | "world3/construction"
    | "world7/minehead";
  /** What uses it up; null while no Script can. */
  script: { id: keyof ScriptMap; mode: string | null } | null;
};

/** Small cogs that come at the daily reset and find no place. They come by
 *  themselves, so they are no Daily allowance. */
export type SmallCogsLost = {
  coming: number;
  /** The free Spare places, fewer than `coming`. */
  room: number;
  lostAt: number | null;
};

/** The uses that wait on a Shaker of the Sushi Station. They stack from day
 *  to day and none is ever lost, so they are no Daily allowance. */
export type ShakerUses = { kind: ShakerKind; uses: number };

export type Daily = {
  /** When the Save was built, by our clock in ms. */
  savedAt: number | null;
  /** Without those that the Save does not hold every number of. */
  allowances: DailyAllowance[];
  /** null when there is room, or when the Save does not say. */
  smallCogs: SmallCogsLost | null;
  /** Every Shaker the account has bought, in the game's order. null when none
   *  has a use waiting, or when the Save does not say. */
  shakers: ShakerUses[] | null;
};

export type DailyNumbers = {
  savedAt: number | null;
  gemBossKillsLeft: number | null;
  /** 0 without Boron. */
  particleUpgradesLeft: number | null;
  particleUpgradesADay: number | null;
  jewelCogsTaken: number | null;
  jewelCogsADay: number | null;
  ultiCogsWaiting: number | null;
  smallCogsADay: number | null;
  freeSparePlaces: { atLeast: number; atMost: number } | null;
  mineheadOpen: boolean | null;
  mineheadTriesLeft: number | null;
  opponentsBeaten: number | null;
  /** The bought Shakers; null when the Save does not say. */
  shakerUses: ShakerUses[] | null;
  /** The daily reset by our clock, in ms. */
  resetAt: number | null;
};

/** The game takes one off first and then asks for more than 4.
 *  @see docs/game-data/construction.md#jewel-cogs */
export const JEWEL_COG_NEEDS_WAITING = 6;

/** How many Jewel Cogs the day still gives; null when the Save does not say. */
export const jewelCogsLeft = ({
  jewelCogsTaken: taken,
  jewelCogsADay: aDay,
}: Pick<DailyNumbers, "jewelCogsTaken" | "jewelCogsADay">): number | null =>
  aDay === 0
    ? 0
    : taken === null || aDay === null
      ? null
      : Math.max(0, aDay - taken);

export const dailyOf = (numbers: DailyNumbers): Daily => {
  const {
    gemBossKillsLeft,
    particleUpgradesLeft,
    smallCogsADay,
    freeSparePlaces,
  } = numbers;
  const lostAt = numbers.resetAt;
  const allowances: DailyAllowance[] = [];
  if (gemBossKillsLeft !== null) {
    allowances.push({
      allowance: "gemBossKills",
      left: gemBossKillsLeft,
      blockedBy: null,
      lostAt,
      page: "general/boss-farmer",
      script: { id: "general.gemBossFarmer.run", mode: null },
    });
  }
  if (particleUpgradesLeft !== null) {
    allowances.push({
      allowance: "particleUpgrades",
      left: particleUpgradesLeft,
      aDay: numbers.particleUpgradesADay,
      blockedBy: "unknown",
      lostAt,
      page: "world2/alchemy",
      script: { id: "world2.alchemy.alchemy", mode: "particles" },
    });
  }
  const jewelCogs = jewelCogsOf(numbers);
  if (jewelCogs) {
    allowances.push(jewelCogs);
  }
  const triesLeft = mineheadTriesLeft(numbers);
  if (triesLeft !== null) {
    allowances.push({
      allowance: "minehead",
      left: triesLeft,
      blockedBy: null,
      lostAt,
      page: "world7/minehead",
      script: { id: "world7.minehead.minehead", mode: "play" },
    });
  }
  const short =
    smallCogsADay !== null &&
    freeSparePlaces !== null &&
    freeSparePlaces.atMost < smallCogsADay;
  return {
    savedAt: numbers.savedAt,
    allowances,
    smallCogs: short
      ? { coming: smallCogsADay, room: freeSparePlaces.atMost, lostAt }
      : null,
    shakers: numbers.shakerUses?.some(({ uses }) => uses > 0)
      ? numbers.shakerUses
      : null,
  };
};

/** With the daily tries as they were seen in the game, which are newer than the
 *  Save until the next one. */
export const withTriesSeen = (
  daily: Daily,
  triesSeen: { left: number } | null
): Daily =>
  triesSeen === null
    ? daily
    : {
        ...daily,
        allowances: daily.allowances.map((entry) =>
          entry.allowance === "minehead"
            ? { ...entry, left: triesSeen.left }
            : entry
        ),
      };

/** The Save with the Jewel Cogs that the `collect` mode saw since: a Save is
 *  minutes behind the game. */
export const withJewelCogsSeen = (
  daily: Daily,
  seen: JewelCogsSeen | null
): Daily => ({
  ...daily,
  allowances: daily.allowances.map((one) =>
    one.allowance === "jewelCogs"
      ? {
          ...one,
          left: newestCount(seen, { left: one.left, at: daily.savedAt })!,
        }
      : one
  ),
});

/** The same for the Particle upgrades, as Alchemy's `particles` mode saw them. */
export const withParticleUpgradesSeen = (
  daily: Daily,
  seen: CountSeen | null
): Daily => ({
  ...daily,
  allowances: daily.allowances.map((one) =>
    one.allowance === "particleUpgrades"
      ? {
          ...one,
          left: newestCount(seen, { left: one.left, at: daily.savedAt })!,
        }
      : one
  ),
});

/** With what stops the Particle upgrades left, by the rules that plan them. */
export const withParticlesBlocked = (
  daily: Daily,
  blockedBy: ParticlesBlockedBy | null
): Daily => ({
  ...daily,
  allowances: daily.allowances.map((one) =>
    one.allowance === "particleUpgrades" ? { ...one, blockedBy } : one
  ),
});

/** The daily tries that can still be played: none while Minehead is closed or
 *  once all Opponents are beaten. null when the Save does not say. */
const mineheadTriesLeft = ({
  mineheadOpen: open,
  mineheadTriesLeft: left,
  opponentsBeaten: beaten,
}: DailyNumbers): number | null =>
  open === false || (beaten !== null && beaten >= OPPONENTS.length)
    ? 0
    : open === null || beaten === null
      ? null
      : left;

const jewelCogsOf = (numbers: DailyNumbers): DailyAllowance | null => {
  const { ultiCogsWaiting, freeSparePlaces, resetAt } = numbers;
  const left = jewelCogsLeft(numbers);
  if (left === null || ultiCogsWaiting === null || freeSparePlaces === null) {
    return null;
  }
  return {
    allowance: "jewelCogs",
    left,
    aDay: numbers.jewelCogsADay,
    blockedBy:
      ultiCogsWaiting < JEWEL_COG_NEEDS_WAITING
        ? "tooFewWaiting"
        : freeSparePlaces.atMost === 0
          ? "noFreeSparePlace"
          : freeSparePlaces.atLeast === 0
            ? "unknown"
            : null,
    lostAt: resetAt,
    page: "world3/construction",
    script: { id: "world3.construction.construction", mode: "collect" },
  };
};
