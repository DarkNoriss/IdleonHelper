/**
 * The game's own tables behind Minehead, as its code has them.
 * @see docs/game-data/minehead.md
 */

export type OpponentInfo = {
  name: string;
  /** What beating it gives for good, null when the game gives nothing yet. */
  reward: string | null;
};

const opponent = (
  name: string,
  reward: string | null = null
): OpponentInfo => ({ name, reward });

/** By how many were beaten before it. */
export const OPPONENTS: readonly OpponentInfo[] = [
  opponent("Bronzehead", "x1.10 damage and drop rate"),
  opponent("Gemhead", "+2% Research AFK"),
  opponent("Yarnhead", "+1 Lens"),
  opponent("Sashimihead", "+40 levels for Blooming Axe"),
  opponent("Bleckhead", "+1% damage per Weapon Power"),
  opponent("Saturnhead", "Bubba's upgrades cost half"),
  opponent("Basshead", "x1.5 Mine Currency"),
  opponent("Kelphead", "one more Atom, for Mine Currency"),
  opponent("Snouthead", "+2 Exotic Market buys a week"),
  opponent("Threadhead", "+80 blessing levels"),
  opponent("Clownhead", "+3% Research AFK"),
  opponent("Goldhead", "x1.25 Sushi bucks"),
  opponent("Maizehead", "+1 Lens"),
  opponent("Ironhead", "+30 Grind Time levels a day"),
  opponent("Purrhead", "+2% grand discovery per Spelunking level"),
  opponent("Screamhead", "+10 Kattlekruk bubble levels a day"),
  opponent("Ballhead", "Magnesium Atom +20 days"),
  opponent("Grosshead", "x1.05 Chemical Plants"),
  opponent("Blindhead", "+1 Trimmed Construction slot"),
  opponent("Detahead", "x1.25 Monument AFK hours"),
  opponent("Brainhead", "+1 Lens"),
  opponent("Raspberryhead", "+2% Hat Rack bonus"),
  opponent("Leopahead", "x1.5 daily amber"),
  opponent("Baldhead"),
  opponent("Royalhead"),
  opponent("Stouthead"),
  opponent("Chillhead"),
  opponent("Summerhead"),
  opponent("Tentahead"),
  opponent("Humungohead"),
  opponent("Mr. Minehead"),
  opponent("Boghead"),
];

export type UpgradeInfo = {
  /** As its row on the Upgrades tab has it. */
  name: string;
  /** The highest level, null without one. */
  cap: number | null;
  /** What each level multiplies the cost by. */
  growth: number;
  /** What one level adds to its quantity. */
  perLevel: number;
  /** Whether a Minehead Doubler can go on it. */
  takesDoubler: boolean;
};

const upgrade = (
  name: string,
  growth: number,
  perLevel: number,
  cap: number | null = null
): UpgradeInfo => ({ name, cap, growth, perLevel, takesDoubler: true });

const noDoubler = (info: UpgradeInfo): UpgradeInfo => ({
  ...info,
  takesDoubler: false,
});

/** In the game's order. Its 30th has a cap of 0 and is left out. */
export const UPGRADES: readonly UpgradeInfo[] = [
  upgrade("Base Damage I", 1.1, 1),
  noDoubler(upgrade("Numbas", 6, 1, 17)),
  noDoubler(upgrade("Grid Expansion", 7.5, 1, 16)),
  upgrade("Bettah Numbahs", 1.15, 10),
  upgrade("Mega Damage I", 1.12, 5),
  upgrade("Miney Farmey I", 1.1, 10),
  noDoubler(upgrade("Extra Lives", 250, 1, 7)),
  upgrade("Base Damage II", 1.1, 3),
  upgrade("Golden Tiles", 8, 1, 16),
  upgrade("Big Hit Combos", 1.3, 1),
  upgrade("Boom Blocker", 1e9, 1, 2),
  upgrade("Final Round Fury", 1.3, 2),
  noDoubler(upgrade("Multiplier Madness", 35, 1, 10)),
  upgrade("Moar Moar Multi's", 1.15, 6),
  upgrade("Triple Crown Hunter", 1.16, 1, 250),
  upgrade("Crown Craze", 1.4, 1, 100),
  upgrade("Legal Cheating Button", 6, 1, 20),
  noDoubler(upgrade("Awesome Additives", 35, 1, 10)),
  upgrade("Always Adding", 1.15, 5),
  noDoubler(upgrade("Clutch Overtime Block", 1e5, 1, 1)),
  noDoubler(upgrade("Classic Flags", 500, 1, 8)),
  upgrade("Mega Damage II", 1.1, 20),
  upgrade("Miney Farmey II", 1.15, 15),
  upgrade("Jackpot Time", 1.14, 1),
  noDoubler(upgrade("Record Breaking Jackpots", 1000, 1, 6)),
  upgrade("Base Damage III", 1.1, 12),
  upgrade("El' Cheapo Upgrado", 1.15, 1),
  upgrade("Mega Damage III", 1.12, 50),
  noDoubler(upgrade("Miney Damagey Synergy", 1.25, 2)),
];

/** The rules that name a Minehead upgrade do so by these. */
export const UPGRADE = {
  baseDamage1: 0,
  numbas: 1,
  gridExpansion: 2,
  bettahNumbahs: 3,
  megaDamage1: 4,
  mineyFarmey1: 5,
  extraLives: 6,
  baseDamage2: 7,
  goldenTiles: 8,
  bigHitCombos: 9,
  boomBlocker: 10,
  finalRoundFury: 11,
  multiplierMadness: 12,
  moarMoarMultis: 13,
  tripleCrownHunter: 14,
  crownCraze: 15,
  legalCheatingButton: 16,
  awesomeAdditives: 17,
  alwaysAdding: 18,
  clutchOvertimeBlock: 19,
  classicFlags: 20,
  megaDamage2: 21,
  mineyFarmey2: 22,
  jackpotTime: 23,
  recordBreakingJackpots: 24,
  baseDamage3: 25,
  elCheapoUpgrado: 26,
  megaDamage3: 27,
  mineyDamageySynergy: 28,
} as const;

export type GridSize = { columns: number; rows: number };

const grid = (columns: number, rows: number): GridSize => ({ columns, rows });

/** By the level of Grid Expansion. */
export const GRIDS: readonly GridSize[] = [
  grid(3, 3),
  grid(4, 3),
  grid(5, 3),
  grid(4, 4),
  grid(6, 3),
  grid(5, 4),
  grid(6, 4),
  grid(7, 4),
  grid(6, 5),
  grid(7, 5),
  grid(8, 5),
  grid(9, 5),
  grid(10, 5),
  grid(9, 6),
  grid(10, 6),
  grid(11, 6),
  grid(12, 6),
];
