/**
 * Which Minehead upgrades to buy, in which order and why (ADR 0073). Pure and
 * on plain data. It simulates millions of games, so ask a worker (ADR 0014).
 *
 * A buy cannot be undone, so nothing is bought on a number that is not known:
 * without the Mine Currency per hour no currency upgrade is, and the plan saves
 * up for the best upgrade however long that takes.
 */
import { gameKit, type OutsideGame } from "./game";
import {
  baseDamageWith,
  isMaxed,
  mineCurrencyPerHourWith,
  type MineheadAccount,
  upgradeCost,
  upgradeQuantity,
  upgradeResearchLevel,
  withLevels,
} from "./rules";
import {
  createStrengthMeter,
  type Measured,
  type StrengthMeter,
} from "./strength";
import { UPGRADE, UPGRADES } from "./tables";

/** A currency upgrade must bring back this many times its cost ... */
const PAYS_BACK = 2;
/** ... within this time. */
const PAYBACK_HOURS = 30 * 24;
/** The longest it saves up for one upgrade. */
const SAVE_UP_HOURS = 7 * 24;
/** What it buys while it saves up costs less than this share of the target. */
const SMALL_SHARE = 0.02;

const BASE_DAMAGE: readonly number[] = [
  UPGRADE.baseDamage1,
  UPGRADE.baseDamage2,
  UPGRADE.baseDamage3,
  UPGRADE.megaDamage1,
  UPGRADE.megaDamage2,
  UPGRADE.megaDamage3,
];
const CURRENCY: readonly number[] = [
  UPGRADE.mineyFarmey1,
  UPGRADE.mineyFarmey2,
  UPGRADE.mineyDamageySynergy,
  UPGRADE.elCheapoUpgrado,
];
/** They change the tiles or how long a game lasts. Flags are not used. */
const TILES: readonly number[] = UPGRADES.map((_, upgrade) => upgrade).filter(
  (upgrade) =>
    !BASE_DAMAGE.includes(upgrade) &&
    !CURRENCY.includes(upgrade) &&
    upgrade !== UPGRADE.classicFlags
);
/** One level of these is lost in the noise: measured 10 levels at a time. */
const LEVELS_AT_ONCE = 10;
const SMALL_STEPS: readonly number[] = [
  UPGRADE.bettahNumbahs,
  UPGRADE.bigHitCombos,
  UPGRADE.finalRoundFury,
  UPGRADE.moarMoarMultis,
  UPGRADE.tripleCrownHunter,
  UPGRADE.crownCraze,
  UPGRADE.alwaysAdding,
  UPGRADE.jackpotTime,
];

export type BuyPlanInput = {
  account: MineheadAccount;
  /** With the Depth Charges of the next Opponent. */
  outside: OutsideGame;
  mineCurrency: number | null;
  /** Mine Currency per hour, measured with the account's levels. */
  currencyPerHour: number | null;
  /** Percent, from `sushiDiscount`. */
  discount: number | null;
  /** Of the character that buys: it opens the Minehead upgrades. */
  researchLevel: number | null;
  /** From `serverCostValue`, the assumed one if left out. */
  costServerValue?: number;
};

export type BuySearch = {
  /** Simulated games for one Strength. */
  games?: number;
  /** "full" tries every Play rule after each buy: slow, for tests. */
  search?: "short" | "full";
};

export type BuyReason =
  /** The most Strength for its cost. */
  | {
      kind: "strength";
      /** The share of Strength that this level adds. */
      gain: number;
    }
  /** The same among what is cheap enough while the plan saves up. */
  | { kind: "meanwhile"; gain: number; savingFor: number }
  /** It brings back at least twice its cost in 30 days: as more Mine Currency,
   *  or as lower costs. */
  | {
      kind: "currency" | "cheaper";
      /** How many times its cost it brings back in 30 days. */
      timesBack: number;
    };

export type PlannedBuy = {
  upgrade: number;
  /** The level this buy leads to. */
  level: number;
  cost: number;
  why: BuyReason;
};

export type SavingUp = {
  upgrade: number;
  level: number;
  cost: number;
  /** The share of Strength that this level adds. */
  gain: number;
  /** The Mine Currency still missing after the buys. */
  short: number;
  /** Until it can be paid. null while the Mine Currency per hour is not
   *  known. */
  hours: number | null;
};

export type BuyPlan = {
  /** One level each, in this order, all paid from the Mine Currency there is. */
  buys: PlannedBuy[];
  savingFor: SavingUp | null;
  /** Before and after the buys, both in the base damages of today. */
  strength: { before: number; after: number };
  /** Mine Currency after the buys. */
  left: number;
};

/** What the account is at one point of the plan. */
export type Purse = {
  account: MineheadAccount;
  mineCurrency: number;
  /** null while it is not measured. */
  currencyPerHour: number | null;
};

export type Spending = {
  /** What to buy at once, null when nothing is. */
  buy: PlannedBuy | null;
  savingFor: SavingUp | null;
};

/** null when a level, a price or a number of the game is not known. */
export const planBuys = (
  input: BuyPlanInput,
  search: BuySearch = {}
): BuyPlan | null => {
  const planner = createBuyPlanner(input, search);
  if (planner === null) {
    return null;
  }
  const start = planner.start;
  const buys: PlannedBuy[] = [];
  let purse = start;
  let next = planner.next(purse);
  while (next.buy !== null) {
    buys.push(next.buy);
    purse = planner.pay(purse, next.buy);
    next = planner.next(purse);
  }
  return {
    buys,
    savingFor: next.savingFor,
    strength: {
      before: planner.strength(start.account),
      after: planner.strength(purse.account),
    },
    left: purse.mineCurrency,
  };
};

export type BuyPlanner = {
  /** The account as it is. */
  start: Purse;
  /** What the rule of ADR 0073 does with this purse. */
  next: (purse: Purse) => Spending;
  pay: (purse: Purse, buy: PlannedBuy) => Purse;
  /** In the base damages of `start`. */
  strength: (account: MineheadAccount) => number;
};

type Choice = { upgrade: number; cost: number; gain: number };

/** One step of the plan at a time, and Strength on its own. What was measured
 *  is kept from step to step. null as with `planBuys`. */
export const createBuyPlanner = (
  input: BuyPlanInput,
  search: BuySearch = {}
): BuyPlanner | null => {
  const { account, outside, discount, researchLevel, costServerValue } = input;
  const costs = UPGRADES.map((_, upgrade) =>
    upgradeCost(upgrade, account, discount, costServerValue)
  );
  if (
    input.mineCurrency === null ||
    researchLevel === null ||
    costs.includes(null) ||
    UPGRADES.some((_, upgrade) => upgradeQuantity(upgrade, account) === null) ||
    gameKit(account, outside) === null ||
    // Else the base damage upgrades would drop out, and worse ones be bought
    baseDamageWith(1, account, withLevels(account, UPGRADE.baseDamage1, 1)) ===
      null
  ) {
    return null;
  }
  const meter = createStrengthMeter(search);
  const start: Purse = {
    account,
    mineCurrency: input.mineCurrency,
    currencyPerHour: input.currencyPerHour,
  };
  let latest: Measured | undefined;

  const costOf = (upgrade: number, at: MineheadAccount): number =>
    upgradeCost(upgrade, at, discount, costServerValue)!;
  const canBuy = (upgrade: number, at: MineheadAccount): boolean =>
    isMaxed(upgrade, at) === false &&
    upgradeResearchLevel(upgrade) <= researchLevel;

  const next = (purse: Purse): Spending => {
    const { account: at, mineCurrency, currencyPerHour } = purse;
    const own = bestCurrencyUpgrade(purse, canBuy, costOf);
    if (own !== null) {
      return { buy: own, savingFor: null };
    }
    const here = meter(gameKit(at, outside)!, latest);
    latest = here;
    const choices = [...BASE_DAMAGE, ...TILES]
      .filter((upgrade) => canBuy(upgrade, at))
      .map((upgrade) => ({
        upgrade,
        cost: costOf(upgrade, at),
        gain: gainOf(upgrade, at, outside, here, meter),
      }));
    // Not known how much comes in a week: then nothing is passed over
    const reach =
      currencyPerHour === null
        ? Infinity
        : mineCurrency + SAVE_UP_HOURS * currencyPerHour;
    const best = bestValue(choices, reach);
    if (best === null) {
      return { buy: null, savingFor: null };
    }
    const { upgrade, cost } = best;
    const gain = Math.expm1(best.gain);
    if (cost <= mineCurrency) {
      return {
        buy: buyOf(best, at, { kind: "strength", gain }),
        savingFor: null,
      };
    }
    const small = bestValue(
      choices.filter((choice) => choice.cost < SMALL_SHARE * cost),
      // Not so much that the one it waits for goes out of reach
      Math.min(mineCurrency, reach - cost)
    );
    return {
      buy:
        small &&
        buyOf(small, at, {
          kind: "meanwhile",
          gain: Math.expm1(small.gain),
          savingFor: upgrade,
        }),
      savingFor: {
        upgrade,
        level: at.upgradeLevels[upgrade]! + 1,
        cost,
        gain,
        short: cost - mineCurrency,
        hours:
          currencyPerHour === null
            ? null
            : (cost - mineCurrency) / currencyPerHour,
      },
    };
  };

  return {
    start,
    next,
    pay: (purse, { upgrade, cost }) => {
      const then = withLevels(purse.account, upgrade, 1);
      return {
        account: then,
        mineCurrency: purse.mineCurrency - cost,
        currencyPerHour:
          purse.currencyPerHour === null
            ? null
            : (mineCurrencyPerHourWith(
                purse.currencyPerHour,
                purse.account,
                then
              ) ?? purse.currencyPerHour),
      };
    },
    strength: (at) =>
      meter(gameKit(at, outside)!, latest).strength *
      baseDamageWith(1, account, at)!,
  };
};

const buyOf = (
  { upgrade, cost }: Pick<Choice, "upgrade" | "cost">,
  at: MineheadAccount,
  why: BuyReason
): PlannedBuy => ({
  upgrade,
  level: at.upgradeLevels[upgrade]! + 1,
  cost,
  why,
});

/** The most Strength for its cost, of what costs no more than `most`. */
const bestValue = (
  choices: readonly Choice[],
  most: number
): Choice | null =>
  choices.reduce<Choice | null>(
    (best, choice) =>
      choice.cost <= most &&
      choice.gain > 0 &&
      (best === null || choice.gain / choice.cost > best.gain / best.cost)
        ? choice
        : best,
    null
  );

/** What one level adds to the logarithm of Strength, so that gains add up. */
const gainOf = (
  upgrade: number,
  at: MineheadAccount,
  outside: OutsideGame,
  here: Measured,
  meter: StrengthMeter
): number => {
  if (BASE_DAMAGE.includes(upgrade)) {
    return Math.log(baseDamageWith(1, at, withLevels(at, upgrade, 1))!);
  }
  const { cap } = UPGRADES[upgrade]!;
  const levels = SMALL_STEPS.includes(upgrade)
    ? Math.min(
        LEVELS_AT_ONCE,
        (cap ?? Infinity) - at.upgradeLevels[upgrade]!
      )
    : 1;
  const then = gameKit(withLevels(at, upgrade, levels), outside)!;
  return Math.log(meter(then, here).strength / here.strength) / levels;
};

/** The currency upgrade that brings back the most for its cost, if that is
 *  enough and it can be paid now. */
const bestCurrencyUpgrade = (
  { account, mineCurrency, currencyPerHour }: Purse,
  canBuy: (upgrade: number, at: MineheadAccount) => boolean,
  costOf: (upgrade: number, at: MineheadAccount) => number
): PlannedBuy | null => {
  if (currencyPerHour === null) {
    return null;
  }
  let best: PlannedBuy | null = null;
  let most = 0;
  for (const upgrade of CURRENCY) {
    const cost = costOf(upgrade, account);
    if (!canBuy(upgrade, account) || cost > mineCurrency) {
      continue;
    }
    const then = withLevels(account, upgrade, 1);
    const cheaper = upgrade === UPGRADE.elCheapoUpgrado;
    const back = cheaper
      ? // Off all that is spent in that time
        (1 -
          costOf(UPGRADE.baseDamage1, then) /
            costOf(UPGRADE.baseDamage1, account)) *
        (mineCurrency - cost + PAYBACK_HOURS * currencyPerHour)
      : PAYBACK_HOURS *
        ((mineCurrencyPerHourWith(currencyPerHour, account, then) ??
          currencyPerHour) -
          currencyPerHour);
    const timesBack = back / cost;
    if (timesBack >= PAYS_BACK && timesBack > most) {
      most = timesBack;
      best = buyOf({ upgrade, cost }, account, {
        kind: cheaper ? "cheaper" : "currency",
        timesBack,
      });
    }
  }
  return best;
};
