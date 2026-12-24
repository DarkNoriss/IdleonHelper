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
