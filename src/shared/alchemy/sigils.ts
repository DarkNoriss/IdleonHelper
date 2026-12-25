/**
 * The Sigils of the game, in its own order: the Save counts them from 0, the
 * game's list of characters from 1.
 * @see docs/game-data/alchemy.md#sigils
 */
import type { SavedSigil } from "@/types/alchemy";

export type SigilRule = {
  name: string;
  /** The charge each tier needs, from tier 0. Only that of tier 0 is taken off
   *  when it is reached, so the others are totals. */
  charges: readonly number[];
  /** What each tier gives, before anything multiplies it. */
  values: readonly number[];
};

const sigil = (
  name: string,
  charges: readonly number[],
  values: readonly number[]
): SigilRule => ({ name, charges, values });

export const SIGILS: readonly SigilRule[] = [
  sigil(
    "Big Muscle",
    [2, 100, 50_000, 250_000, 10_000_000],
    [10, 20, 40, 100, 200]
  ),
  sigil(
    "Pumped Kicks",
    [3, 150, 60_000, 300_000, 20_000_000],
    [10, 20, 40, 100, 200]
  ),
  sigil(
    "Odd Litearture",
    [5, 200, 70_000, 400_000, 30_000_000],
    [10, 20, 40, 100, 200]
  ),
  sigil(
    "Good Fortune",
    [8, 300, 90_000, 500_000, 50_000_000],
    [10, 20, 40, 100, 200]
  ),
  sigil(
    "Plunging Sword",
    [15, 700, 100_000, 600_000, 60_000_000],
    [75, 225, 1000, 5000, 10_000]
  ),
  sigil(
    "Wizardly Hat",
    [24, 1250, 130_000, 700_000, 100_000_000],
    [10, 20, 30, 50, 60]
  ),
  sigil(
    "Envelope Pile",
    [60, 2500, 160_000, 1_000_000, 250_000_000],
    [12, 25, 40, 65, 75]
  ),
  sigil(
    "Shiny Beacon",
    [120, 4000, 200_000, 1_400_000, 70_000_000],
    [1, 2, 5, 10, 12]
  ),
  sigil(
    "Metal Exterior",
    [250, 7000, 240_000, 1_700_000, 200_000_000],
    [6, 12, 20, 50, 70]
  ),
  sigil(
    "Two Starz",
    [500, 10_000, 280_000, 2_200_000, 300_000_000],
    [10, 25, 45, 100, 125]
  ),
  sigil(
    "Pipe Gauge",
    [700, 12_000, 320_000, 2_600_000, 600_000_000],
    [10, 20, 30, 60, 75]
  ),
  sigil(
    "Trove",
    [1300, 14_000, 400_000, 3_000_000, 1_250_000_000],
    [10, 20, 30, 100, 150]
  ),
  sigil(
    "Pea Pod",
    [2100, 15_000, 420_000, 3_500_000, 2_500_000_000],
    [25, 50, 100, 450, 600]
  ),
  sigil(
    "Tuft Of Hair",
    [3000, 25_000, 450_000, 4_300_000, 6_000_000_000],
    [3, 6, 10, 15, 20]
  ),
  sigil(
    "Emoji Veggie",
    [4500, 33_000, 480_000, 5_500_000, 12_000_000_000],
    [10, 25, 40, 60, 80]
  ),
  sigil(
    "Vip Parchment",
    [6300, 42_000, 520_000, 6_700_000, 25_000_000_000],
    [10, 25, 50, 100, 150]
  ),
  sigil(
    "Dream Catcher",
    [7000, 50_000, 560_000, 8_200_000, 40_000_000_000],
    [1, 2, 4, 10, 15]
  ),
  sigil(
    "Duster Studs",
    [8000, 60_000, 600_000, 10_000_000, 60_000_000_000],
    [3, 7, 15, 25, 40]
  ),
  sigil(
    "Garlic Glove",
    [9000, 70_000, 650_000, 12_000_000, 100_000_000_000],
    [15, 35, 60, 90, 95]
  ),
  sigil(
    "Lab Tesstube",
    [12_000, 80_000, 700_000, 14_000_000, 200_000_000_000],
    [8, 20, 35, 70, 100]
  ),
  sigil(
    "Peculiar Vial",
    [17_000, 120_000, 750_000, 15_000_000, 350_000_000_000],
    [15, 25, 35, 50, 65]
  ),
  sigil(
    "Loot Pile",
    [23_000, 160_000, 900_000, 16_000_000, 500_000_000_000],
    [10, 20, 30, 60, 100]
  ),
  sigil(
    "Div Spiral",
    [26_000, 200_000, 1_200_000, 17_000_000, 700_000_000_000],
    [10, 30, 50, 100, 150]
  ),
  sigil(
    "Cool Coin",
    [30_000, 250_000, 2_000_000, 20_000_000, 1_000_000_000_000],
    [20, 50, 100, 250, 400]
  ),
];

export const PEA_POD = 12;
export const PECULIAR_VIAL = 20;
export const HIGHEST_TIER = 4;
/** Only the first ones charge, by the game's own loop. */
export const CHARGING_CHARACTERS = 11;

/** What a Sigil gives at a tier; -1 is one not found yet. */
export const sigilValue = (place: number, tier: number): number =>
  tier < 0 ? 0 : SIGILS[place]!.values[Math.min(tier, HIGHEST_TIER)]!;

/** The charge a Sigil still misses to its next tier; 0 is full, waiting for the
 *  game's fourth Alchemy tab. "none" at the highest tier, or when the next one
 *  is not opened. null when the Save does not say. */
export const missingCharge = (
  place: number,
  { charge, tier, opened }: SavedSigil
): number | "none" | null => {
  if (tier === null) {
    return null;
  }
  const next = tier + 1;
  if (next > HIGHEST_TIER || opened[next] === false) {
    return "none";
  }
  return charge === null || opened[next] === null
    ? null
    : Math.max(0, SIGILS[place]!.charges[next]! - charge);
};

/** Hours to the next tier with some characters on a Sigil. `rate` is what one
 *  charges an hour; the least rate gives the longest time. null when it cannot
 *  be told, Infinity when nobody charges it. */
export const hoursToNextTier = (
  place: number,
  sigil: SavedSigil,
  { rate, characters }: { rate: number; characters: readonly number[] }
): number | "none" | null => {
  const missing = missingCharge(place, sigil);
  if (typeof missing !== "number" || missing === 0) {
    return missing;
  }
  const charging = characters.filter((one) => one < CHARGING_CHARACTERS).length;
  return missing / (charging * rate);
};
