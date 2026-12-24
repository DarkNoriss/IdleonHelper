/**
 * The buys that come after those of today, as Mine Currency comes in (ADR
 * 0073). Pure, and it simulates as much as the plan itself: ask a worker (ADR
 * 0014).
 */
import type {
  BuyPlan,
  BuyPlanInput,
  BuyPlanner,
  PlannedBuy,
  Purse,
} from "./buy-plan";
import { mineCurrencyPerHourWith, withLevels } from "./rules";

/** It looks again at least this often, as Minehead Auto plans once a day. */
const LOOKS_EACH_HOURS = 24;
/** Nobody waits longer than this for a buy. */
const FURTHEST_HOURS = 365 * 24;

export type LaterBuy = PlannedBuy & {
  /** From now until it is bought. null while the Mine Currency per hour is not
   *  known. */
  hours: number | null;
};

/** @param until - So many levels, or what is bought in so many hours, which
 *  needs a known Mine Currency per hour. */
export const buyAhead = (
  planner: BuyPlanner,
  from: Purse,
  until: { buys?: number; hours?: number }
): { buys: LaterBuy[]; purse: Purse } => {
  const { buys: most = Infinity, hours: end = FURTHEST_HOURS } = until;
  const buys: LaterBuy[] = [];
  let purse = from;
  let hours = 0;
  while (buys.length < most) {
    const { buy, savingFor } = planner.next(purse);
    const { currencyPerHour } = purse;
    if (buy !== null) {
      buys.push({ ...buy, hours: currencyPerHour === null ? null : hours });
      purse = planner.pay(purse, buy);
      continue;
    }
    if (currencyPerHour === null) {
      // Without a rate only a number of buys ends it
      if (savingFor === null || most === Infinity) {
        break;
      }
      purse = { ...purse, mineCurrency: savingFor.cost };
      continue;
    }
    if (hours >= end || currencyPerHour <= 0) {
      break;
    }
    const untilPaid = savingFor?.hours ?? Infinity;
    const wait = Math.min(LOOKS_EACH_HOURS, end - hours, untilPaid);
    hours += wait;
    const mineCurrency = purse.mineCurrency + wait * currencyPerHour;
    purse = {
      ...purse,
      // Rounding must not leave it a hair short of the cost
      mineCurrency:
        wait === untilPaid
          ? Math.max(mineCurrency, savingFor!.cost)
          : mineCurrency,
    };
  }
  return { buys, purse };
};

/** What to plan from once the plan's buys are made. */
export const afterBuys = (input: BuyPlanInput, plan: BuyPlan): BuyPlanInput => {
  const account = plan.buys.reduce(
    (bought, { upgrade }) => withLevels(bought, upgrade, 1),
    input.account
  );
  return {
    ...input,
    account,
    mineCurrency: plan.left,
    currencyPerHour:
      input.currencyPerHour === null
        ? null
        : (mineCurrencyPerHourWith(
            input.currencyPerHour,
            input.account,
            account
          ) ?? input.currencyPerHour),
  };
};
