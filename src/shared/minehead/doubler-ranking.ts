/**
 * Where the next Minehead Doublers gain most (#543): advice for the player, as
 * a placed one can never be taken back and no Script places any. Modelled, and
 * never checked in the game.
 *
 * Each upgrade that takes one is scored doubled against not doubled, by
 * Strength; one that brings Mine Currency or lowers costs by the Strength that
 * 30 days of it buy. The best takes the first place, and the rest are scored
 * again with it placed. Pure, and it simulates much: ask a worker (ADR 0014).
 */
import {
  type BuyPlanInput,
  type BuySearch,
  createBuyPlanner,
  PAYBACK_HOURS,
} from "./buy-plan";
import { buyAhead } from "./buys-ahead";
import { mineCurrencyPerHourWith, type MineheadAccount } from "./rules";
import { UPGRADE, UPGRADES } from "./tables";

const PLACES = 5;

const CURRENCY: readonly number[] = [
  UPGRADE.mineyFarmey1,
  UPGRADE.mineyFarmey2,
  UPGRADE.elCheapoUpgrado,
];

export type DoublerPlace = {
  upgrade: number;
  /** The share of Strength it adds with those before it placed. */
  gain: number;
  /** "currency": of the Strength that 30 days of buying lead to. */
  by: "strength" | "currency";
};

export type MineheadDoublerRanking = {
  /** The best first, five at most. */
  places: DoublerPlace[];
  /** Whether those that bring Mine Currency or lower costs were scored: not
   *  while the Mine Currency per hour is unknown. */
  currencyRanked: boolean;
};

/** null as with `planBuys`. */
export const rankMineheadDoublers = (
  input: BuyPlanInput,
  search: BuySearch = {}
): MineheadDoublerRanking | null => {
  const planner = createBuyPlanner(input, search);
  if (planner === null || input.account.doubledUpgrades === null) {
    return null;
  }
  const { mineCurrency, currencyPerHour } = planner.start;
  const inThirtyDays = (account: MineheadAccount): number => {
    const { purse } = buyAhead(
      planner,
      {
        account,
        mineCurrency,
        currencyPerHour:
          mineCurrencyPerHourWith(currencyPerHour!, input.account, account) ??
          currencyPerHour,
      },
      { hours: PAYBACK_HOURS }
    );
    return planner.strength(purse.account);
  };
  const scored = UPGRADES.flatMap(({ takesDoubler }, upgrade) =>
    takesDoubler &&
    input.account.upgradeLevels[upgrade]! > 0 &&
    (currencyPerHour !== null || !CURRENCY.includes(upgrade))
      ? [upgrade]
      : []
  );

  const places: DoublerPlace[] = [];
  let { account } = input;
  while (places.length < PLACES) {
    const now = planner.strength(account);
    let later: number | null = null;
    let best: DoublerPlace | null = null;
    for (const upgrade of scored) {
      if (account.doubledUpgrades!.includes(upgrade)) {
        continue;
      }
      const doubled = withDoubler(account, upgrade);
      const brings = CURRENCY.includes(upgrade);
      const gain = brings
        ? inThirtyDays(doubled) / (later ??= inThirtyDays(account)) - 1
        : planner.strength(doubled) / now - 1;
      if (gain > 0 && (best === null || gain > best.gain)) {
        best = { upgrade, gain, by: brings ? "currency" : "strength" };
      }
    }
    if (best === null) {
      break;
    }
    places.push(best);
    account = withDoubler(account, best.upgrade);
  }
  return { places, currencyRanked: currencyPerHour !== null };
};

const withDoubler = (
  account: MineheadAccount,
  upgrade: number
): MineheadAccount => ({
  ...account,
  doubledUpgrades: [...account.doubledUpgrades!, upgrade],
});
