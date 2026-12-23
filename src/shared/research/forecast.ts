/**
 * The next 30 days of Research EXP (#421, ADR 0056): planned again every day
 * against the layout as it is, left alone. Pure and on plain data, for a
 * worker of its own (ADR 0014). It is a model: no Observation is found on the
 * way, no Grid square bought, and the Grid shapes stay where today's plan puts
 * them.
 */
import type { GridSquare } from "@/types/research";
import {
  HORIZON_DAYS,
  type LensPlanInput,
  PLAN_EVERY_HOURS,
  playPlannedDays,
} from "./lens-plan";
import { expPerHour, playForward, type ResearchBonus } from "./rules";

export type ForecastInput = LensPlanInput & {
  /** The Grid squares with their owners after the planned Grid shape moves. */
  squares: readonly GridSquare[];
};

/** Research EXP earned in total since the start, by the end of a day. */
export type ForecastDay = { planned: number; untouched: number };

/** Both count days of 24 paid hours; null when it is not within the
 *  forecast, 0 when it is so from the start. */
export type Landmarks = {
  /** When a day earns as much as the untouched layout's again: where the
   *  total stops falling behind. */
  rateBack: number | null;
  /** From when the total stays ahead. */
  totalAhead: number | null;
};

export type ResearchForecast = Landmarks & {
  /** The start, then the end of each day. */
  days: ForecastDay[];
  /** The layout's EXP per hour at the start. */
  perHourNow: number;
  /** What the plans add to the total at the end, as a share; null when the
   *  layout earns nothing by itself. */
  gain: number | null;
  /** False when the search for a day's plan stopped at its limit. */
  proven: boolean;
  /** Bonuses counted as 0 on the way. */
  missing: ResearchBonus[];
};

/** A forecast as it is kept for a Research session (#422 compares with it). */
export type KeptForecast = ResearchForecast & {
  /** When the Save it starts from was written, by the game's clock, ms. */
  savedAt: number | null;
};

/** Two totals closer than this share are the same: sums of the same EXP in
 *  other steps differ in their last digits. */
const SAME = 1e-9;

export const landmarksOf = (days: readonly ForecastDay[]): Landmarks => {
  const ahead = days.map(({ planned, untouched }) => {
    const by = planned - untouched;
    return Math.abs(by) <= untouched * SAME ? 0 : by;
  });
  const end = days.length - 1;
  // The rate can be higher for a day and fall again with the next plan, so
  // the day furthest behind counts, not the first good one.
  const furthest = ahead.lastIndexOf(Math.min(...ahead));
  const lowest = ahead[furthest] === 0 ? 0 : furthest;
  const lastNotAhead = ahead.findLastIndex((by) => by <= 0);
  return {
    rateBack: lowest === end ? null : lowest,
    totalAhead:
      lastNotAhead === end ? null : lastNotAhead === 0 ? 0 : lastNotAhead + 1,
  };
};

export const forecastResearch = (
  { account, multiplier, squares }: ForecastInput,
  length = HORIZON_DAYS
): ResearchForecast => {
  const planned = playPlannedDays(
    { account: { ...account, squares }, multiplier },
    length
  );
  const missing = new Set<ResearchBonus>();
  const days: ForecastDay[] = [{ planned: 0, untouched: 0 }];
  let alone = account;
  for (const day of planned) {
    const played = playForward(alone, multiplier, PLAN_EVERY_HOURS);
    alone = played.value.account;
    const last = days.at(-1)!;
    days.push({
      planned: last.planned + day.earned,
      untouched: last.untouched + played.value.earned,
    });
    for (const bonus of [...played.missing, ...day.missing]) {
      missing.add(bonus);
    }
  }
  const { planned: withPlans, untouched } = days.at(-1)!;
  return {
    days,
    ...landmarksOf(days),
    perHourNow: expPerHour(account, multiplier).value,
    gain: untouched > 0 ? withPlans / untouched - 1 : null,
    proven: planned.every(({ proven }) => proven),
    missing: [...missing],
  };
};
