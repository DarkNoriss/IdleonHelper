/**
 * The guide's order, which Minehead Auto's buying is held against (#548). The
 * guide names no steps, so it is read as one level of each in turn (#541), and
 * what the Mine Currency cannot pay is passed over.
 */
import {
  isMaxed,
  type MineheadAccount,
  upgradeCost,
  upgradeResearchLevel,
  withLevels,
} from "./rules";
import { UPGRADE } from "./tables";

export const GUIDE_ORDER: readonly number[] = [
  UPGRADE.mineyFarmey1,
  UPGRADE.boomBlocker,
  UPGRADE.gridExpansion,
  UPGRADE.goldenTiles,
  UPGRADE.numbas,
  UPGRADE.bettahNumbahs,
  UPGRADE.tripleCrownHunter,
  UPGRADE.legalCheatingButton,
  UPGRADE.extraLives,
  UPGRADE.baseDamage2,
  UPGRADE.baseDamage1,
  UPGRADE.megaDamage1,
];

export type GuidePurse = {
  mineCurrency: number;
  /** Percent, from `sushiDiscount`. */
  discount: number;
  /** Of the character that buys: it opens the Minehead upgrades. */
  researchLevel: number;
  /** From `serverCostValue`, the assumed one if left out. */
  costServerValue?: number;
};

/** The account after all of the currency is spent that way. null when a level
 *  is not known. */
export const buyByTheGuide = (
  start: MineheadAccount,
  { mineCurrency, discount, researchLevel, costServerValue }: GuidePurse,
  order: readonly number[] = GUIDE_ORDER
): MineheadAccount | null => {
  let account = start;
  let left = mineCurrency;
  for (let missed = 0, at = 0; missed < order.length; at++) {
    const upgrade = order[at % order.length]!;
    const cost = upgradeCost(upgrade, account, discount, costServerValue);
    if (cost === null) {
      return null;
    }
    if (
      cost > left ||
      isMaxed(upgrade, account) !== false ||
      upgradeResearchLevel(upgrade) > researchLevel
    ) {
      missed++;
      continue;
    }
    left -= cost;
    account = withLevels(account, upgrade, 1);
    missed = 0;
  }
  return account;
};
