import { type GameKit, gameKit } from "../game";
import type { MineheadAccount } from "../rules";
import { UPGRADE, UPGRADES } from "../tables";

export const accountWith = (
  levels: Partial<Record<keyof typeof UPGRADE, number>>,
  more: Partial<MineheadAccount> = {}
): MineheadAccount => {
  const upgradeLevels = UPGRADES.map(() => 0);
  for (const [name, level] of Object.entries(levels)) {
    upgradeLevels[UPGRADE[name as keyof typeof UPGRADE]] = level;
  }
  return {
    upgradeLevels,
    doubledUpgrades: [],
    bestHit: 0,
    jellyBosses: 0,
    summereadingLevel: 0,
    ...more,
  };
};

export const kitWith = (
  levels: Parameters<typeof accountWith>[0],
  { depthCharges = 3, square146 = 0, square166 = 0 } = {}
): GameKit =>
  gameKit(accountWith(levels), { depthCharges, square146, square166 })!;

/** The upgrades of the four games played live (#539), and their base damage. */
export const LIVE = kitWith({
  numbas: 7,
  gridExpansion: 7,
  bettahNumbahs: 72,
  extraLives: 2,
  goldenTiles: 4,
  bigHitCombos: 26,
  boomBlocker: 1,
  finalRoundFury: 9,
  multiplierMadness: 1,
  moarMoarMultis: 3,
  tripleCrownHunter: 1,
  legalCheatingButton: 1,
});
export const LIVE_BASE_DAMAGE = 9522.24;

/** Everything a game can have, for an account far ahead. */
export const RICH = kitWith(
  {
    numbas: 10,
    gridExpansion: 11,
    bettahNumbahs: 72,
    extraLives: 2,
    goldenTiles: 7,
    bigHitCombos: 40,
    boomBlocker: 2,
    finalRoundFury: 9,
    multiplierMadness: 4,
    moarMoarMultis: 30,
    tripleCrownHunter: 40,
    crownCraze: 20,
    legalCheatingButton: 4,
    awesomeAdditives: 3,
    alwaysAdding: 30,
    clutchOvertimeBlock: 1,
    jackpotTime: 100,
    recordBreakingJackpots: 2,
  },
  { depthCharges: 5, square146: 10, square166: 2 }
);

/** Every Minehead upgrade that a game uses at its highest level, those without
 *  one far on, against the last Opponent without any cut of Depth Charges. */
export const LARGEST = kitWith(
  {
    numbas: 17,
    gridExpansion: 16,
    bettahNumbahs: 200,
    extraLives: 7,
    goldenTiles: 16,
    bigHitCombos: 100,
    boomBlocker: 2,
    finalRoundFury: 60,
    multiplierMadness: 10,
    moarMoarMultis: 150,
    tripleCrownHunter: 250,
    crownCraze: 100,
    legalCheatingButton: 20,
    awesomeAdditives: 10,
    alwaysAdding: 150,
    clutchOvertimeBlock: 1,
    jackpotTime: 200,
    recordBreakingJackpots: 6,
  },
  { depthCharges: 19, square146: 50, square166: 3 }
);
