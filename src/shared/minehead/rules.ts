/**
 * The Minehead rules (ADR 0074): one pure copy for the Script, the planning
 * worker and the page. It takes plain data and knows no Save format, no screen
 * and no clock. These are the formulas outside a Minehead game.
 *
 * What cannot be known from what was read is null, never a made-up number.
 * Opponents and Minehead upgrades are known by their index from 0; an
 * Opponent's is the number beaten before it.
 *
 * @see docs/game-data/minehead.md
 */
import type { DepthChargeCuts, MineheadSave } from "@/types/minehead";
import { GRIDS, type GridSize, OPPONENTS, UPGRADE, UPGRADES } from "./tables";

/** The levels of the 29 Minehead upgrades and which of them are doubled. */
export type MineheadUpgrades = Readonly<
  Pick<MineheadSave, "upgradeLevels" | "doubledUpgrades">
>;

/** With what else counts beside the levels. A `MineheadSave` is one. */
export type MineheadAccount = MineheadUpgrades &
  Readonly<Pick<MineheadSave, "bestHit" | "jellyBosses" | "summereadingLevel">>;

/** The two values that only the game's server has. These are from public Saves
 *  and hold until an HP and a cost on the screen give today's. */
export const ASSUMED_SERVER_VALUES = { hp: 1.01, cost: 1.31 } as const;

/** Neither server value counts up to this index. */
const SERVER_VALUE_AFTER = 9;

/** The next Opponent. The last one stays for good. */
export const nextOpponent = (beaten: number): number =>
  Math.min(beaten, OPPONENTS.length - 1);

export const opponentHp = (
  opponent: number,
  serverValue: number = ASSUMED_SERVER_VALUES.hp
): number =>
  (5 + 2 * opponent + opponent ** 2) *
  1.8 ** opponent *
  1.85 ** Math.floor(Math.max(0, opponent - 4) / 3) *
  4 ** Math.floor(Math.max(0, opponent - 5) / 7) *
  serverValue ** Math.max(0, opponent - SERVER_VALUE_AFTER);

/** The server value behind an HP on the screen, null up to the 10th Opponent,
 *  where it does not count. */
export const serverHpValue = (
  opponent: number,
  shownHp: number
): number | null => serverValue(opponent, shownHp, opponentHp(opponent, 1));

const serverValue = (
  index: number,
  shown: number,
  atOne: number | null
): number | null =>
  index > SERVER_VALUE_AFTER &&
  atOne !== null &&
  Number.isFinite(shown) &&
  shown > 0
    ? Math.max(1, (shown / atOne) ** (1 / (index - SERVER_VALUE_AFTER)))
    : null;

/** In every Turn against this Opponent. null while a cut is unknown: one more
 *  or fewer changes a hard game's chance many times over. */
export const depthCharges = (
  opponent: number,
  cuts: DepthChargeCuts
): number | null => {
  const cut = depthChargeCut(cuts);
  if (cut === null) {
    return null;
  }
  const each = (step: number) => Math.floor(opponent / step);
  const charges =
    1 - cut + each(3) + each(7) + each(13) + Math.min(1, each(15)) + each(17);
  return Math.min(40, Math.max(1, charges));
};

/** How many Depth Charges all cuts take away together. */
const depthChargeCut = ({
  superBit66,
  cloud41,
  emporium45,
  legendTalent40,
}: DepthChargeCuts): number | null =>
  superBit66 === null ||
  cloud41 === null ||
  emporium45 === null ||
  legendTalent40 === null
    ? null
    : Number(superBit66) +
      Number(cloud41) +
      Number(emporium45) +
      Math.min(3, Math.ceil(legendTalent40 / 2));

/** The Research level that opens a Minehead upgrade. */
export const upgradeResearchLevel = (upgrade: number): number =>
  1 + 3 * upgrade + Math.floor(upgrade / 3) + Math.floor(upgrade / 11);

export const isMaxed = (
  upgrade: number,
  { upgradeLevels }: MineheadUpgrades
): boolean | null => {
  const { cap } = UPGRADES[upgrade]!;
  const level = upgradeLevels[upgrade] ?? null;
  if (cap === null) {
    return false;
  }
  return level === null ? null : level >= cap;
};

/** The same account with some levels more of one Minehead upgrade. */
export const withLevels = <Account extends MineheadUpgrades>(
  upgrades: Account,
  upgrade: number,
  more: number
): Account => ({
  ...upgrades,
  upgradeLevels: upgrades.upgradeLevels.map((level, i) =>
    i === upgrade && level !== null ? level + more : level
  ),
});

/** What a Minehead upgrade gives in all: a doubled one counts twice. */
export const upgradeQuantity = (
  upgrade: number,
  { upgradeLevels, doubledUpgrades }: MineheadUpgrades
): number | null => {
  const level = upgradeLevels[upgrade] ?? null;
  const { perLevel, takesDoubler } = UPGRADES[upgrade]!;
  if (level === null) {
    return null;
  }
  if (level === 0 || !takesDoubler) {
    return perLevel * level;
  }
  if (doubledUpgrades === null) {
    return null;
  }
  return perLevel * level * (doubledUpgrades.includes(upgrade) ? 2 : 1);
};

/** How many percent the Sushi Station takes off every cost, by the kinds of
 *  Sushi found. Its two bonuses do not add up: the higher one counts. */
export const sushiDiscount = (kindsFound: number | null): number | null => {
  if (kindsFound === null) {
    return null;
  }
  if (kindsFound > 16) {
    return 50;
  }
  return kindsFound > 1 ? 30 : 0;
};

/** What the next level costs. It does not ask whether there is one.
 *  @param discount - Percent, from `sushiDiscount`. */
export const upgradeCost = (
  upgrade: number,
  upgrades: MineheadUpgrades,
  discount: number | null,
  serverValue: number = ASSUMED_SERVER_VALUES.cost
): number | null => {
  const level = upgrades.upgradeLevels[upgrade] ?? null;
  const cheaper = upgradeQuantity(UPGRADE.elCheapoUpgrado, upgrades);
  if (level === null || cheaper === null || discount === null) {
    return null;
  }
  return (
    ((5 + upgrade + Math.max(0, upgrade - 2) ** 1.3) *
      2 ** Math.max(0, upgrade - 4) *
      serverValue ** Math.max(0, upgrade - SERVER_VALUE_AFTER) *
      Math.max(0.1, 1 - discount / 100) *
      UPGRADES[upgrade]!.growth ** level) /
    (1 + cheaper / 100)
  );
};

/** The server value behind a cost on the screen, null up to upgrade 9, where
 *  it does not count. The screen shortens costs, and the later the upgrade the
 *  less that matters. */
export const serverCostValue = (
  upgrade: number,
  shownCost: number,
  upgrades: MineheadUpgrades,
  discount: number | null
): number | null =>
  serverValue(upgrade, shownCost, upgradeCost(upgrade, upgrades, discount, 1));

/** The cost server value that a shown cost fits: `held`, the assumed one, or
 *  the one with two decimals, as both known ones have. null when none fits, or
 *  up to upgrade 9: then something else may be wrong.
 *  @param between - What the true cost can be by the one on the screen. */
export const fittingServerCost = (
  upgrade: number,
  between: readonly [from: number, to: number],
  upgrades: MineheadUpgrades,
  discount: number | null,
  held: number | null
): number | null => {
  const [from, to] = between;
  const middle = (from + to) / 2;
  const behind = serverCostValue(upgrade, middle, upgrades, discount);
  if (behind === null) {
    return null;
  }
  const candidates = [
    held ?? ASSUMED_SERVER_VALUES.cost,
    ASSUMED_SERVER_VALUES.cost,
    Math.round(behind * 100) / 100,
  ];
  return (
    candidates.find((value) => {
      const cost = upgradeCost(upgrade, upgrades, discount, value)!;
      return cost >= from * (1 - 1e-9) && cost <= to * (1 + 1e-9);
    }) ?? null
  );
};

export const gridSize = (upgrades: MineheadUpgrades): GridSize | null => {
  const level = upgradeQuantity(UPGRADE.gridExpansion, upgrades);
  return level === null ? null : GRIDS[Math.min(level, GRIDS.length - 1)]!;
};

/** At the start of a Minehead game, as are the Blocks and Golden Tiles. */
export const lives = (upgrades: MineheadUpgrades): number | null =>
  plus(3, upgradeQuantity(UPGRADE.extraLives, upgrades));

export const blocks = (upgrades: MineheadUpgrades): number | null =>
  upgradeQuantity(UPGRADE.boomBlocker, upgrades);

/** Those bought, and one from the 46th Jelly boss on. */
export const goldenTiles = (account: MineheadAccount): number | null =>
  account.jellyBosses === null
    ? null
    : plus(
        account.jellyBosses > 45 ? 1 : 0,
        upgradeQuantity(UPGRADE.goldenTiles, account)
      );

/** How many the daily reset sets.
 *  @param square147 - The level of that Grid square. */
export const dailyTries = (square147: number | null): number | null =>
  plus(3, square147);

const plus = (base: number, more: number | null): number | null =>
  more === null ? null : base + more;

const BASE_DAMAGES = [
  UPGRADE.baseDamage1,
  UPGRADE.baseDamage2,
  UPGRADE.baseDamage3,
];
const MEGA_DAMAGES = [
  UPGRADE.megaDamage1,
  UPGRADE.megaDamage2,
  UPGRADE.megaDamage3,
];
const MINEY_FARMEYS = [UPGRADE.mineyFarmey1, UPGRADE.mineyFarmey2];

/** The Dancing Coral bonus, a part of base damage and of Mine Currency. */
const coral = ({ summereadingLevel }: MineheadAccount): number | null =>
  summereadingLevel === null ? null : 5 * Math.max(0, summereadingLevel - 200);

/**
 * What a base damage measured with the levels `now` is with the levels `then`.
 * Only what the levels change is worked out; the rest is in the measured
 * number (ADR 0051), so nothing else may differ between the two.
 */
export const baseDamageWith = (
  measured: number,
  now: MineheadAccount,
  then: MineheadUpgrades
): number | null => {
  const flat = growth(
    plus(1, coral(now)),
    quantities(BASE_DAMAGES, now),
    quantities(BASE_DAMAGES, then)
  );
  const percent = growth(
    100,
    quantities(MEGA_DAMAGES, now),
    quantities(MEGA_DAMAGES, then)
  );
  return flat === null || percent === null ? null : measured * flat * percent;
};

/** The same for a measured Mine Currency per hour. */
export const mineCurrencyPerHourWith = (
  measured: number,
  now: MineheadAccount,
  then: MineheadUpgrades
): number | null => {
  const percent = (upgrades: MineheadUpgrades) => {
    const farmed = quantities(MINEY_FARMEYS, upgrades);
    const synergy = upgradeQuantity(UPGRADE.mineyDamageySynergy, upgrades);
    if (farmed === null || synergy === null) {
      return null;
    }
    if (synergy === 0) {
      return farmed;
    }
    return now.bestHit === null
      ? null
      : farmed + synergy * Math.log10(Math.max(1, now.bestHit));
  };
  const grown = growth(plus(100, coral(now)), percent(now), percent(then));
  return grown === null ? null : measured * grown;
};

/** The quantities of these Minehead upgrades together. */
const quantities = (
  ids: readonly number[],
  upgrades: MineheadUpgrades
): number | null =>
  ids.reduce<number | null>((sum, id) => {
    const quantity = upgradeQuantity(id, upgrades);
    return sum === null || quantity === null ? null : sum + quantity;
  }, 0);

/** By what a sum grows. When the part the levels give stays the same, what it
 *  is added to need not be known. */
const growth = (
  base: number | null,
  now: number | null,
  then: number | null
): number | null => {
  if (now === null || then === null) {
    return null;
  }
  if (now === then) {
    return 1;
  }
  return base === null ? null : (base + then) / (base + now);
};
