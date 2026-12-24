/**
 * The next 30 days of Research EXP (#421, ADR 0056): planned again every day
 * against the layout as it is, left alone. Pure and on plain data, for a
 * worker of its own (ADR 0014). It is a model: no Observation is found on the
 * way but those it is told of, no Grid square bought, and the Grid shapes stay where today's plan puts
 * them.
 */
import type { GridSquare } from "@/types/research";
import {
  type Find,
  HORIZON_DAYS,
  type LensPlanInput,
  PLAN_EVERY_HOURS,
  type PlannedDay,
  playPlannedDays,
  withFinds,
} from "./lens-plan";
import { playForward, type ResearchBonus } from "./rules";

export type ForecastInput = LensPlanInput & {
  /** Whether `multiplier` rests on a measured Additive part. */
  additiveMeasured?: boolean;
  /** The Grid squares with their owners after the planned Grid shape moves. */
  squares: readonly GridSquare[];
  /** The Lenses are left to the player, so no plan moves them. */
  lensesStay?: boolean;
  /** The Observations that were really found, once that is known (#422). */
  finds?: readonly Find[];
};

/** Research EXP earned in total since the start, by the end of a day. Until the
 *  Research multiplier is measured, only the two against each other count. */
export type ForecastDay = { planned: number; leftAlone: number };

/** Both count days of 24 paid hours; null when it is not within the
 *  forecast, 0 when it is so from the start. */
export type Landmarks = {
  /** When a day earns as much as the layout left alone again: where the
   *  total stops falling behind. */
  rateBack: number | null;
  /** From when the total stays ahead. */
  totalAhead: number | null;
};

export type ResearchForecast = Landmarks & {
  /** The start, then the end of each day. */
  days: ForecastDay[];
  /** What the plans add to the total at the end, as a share; null when the
   *  layout earns nothing by itself. */
  gain: number | null;
  /** False when the search for a day's plan stopped at its limit. */
  proven: boolean;
  /** Whether it was worked out with a measured Additive part. */
  additiveMeasured?: boolean;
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
  const ahead = days.map(({ planned, leftAlone }) => {
    const by = planned - leftAlone;
    return Math.abs(by) <= leftAlone * SAME ? 0 : by;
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

/** The same days with the Lenses left where they lie. */
const playLeftDays = (
  { account, multiplier }: LensPlanInput,
  days: number,
  { finds }: { finds: readonly Find[] }
): PlannedDay[] => {
  let now = account;
  return Array.from({ length: days }, (_, day) => {
    now = withFinds(now, finds, day);
    const { value, missing } = playForward(now, multiplier, PLAN_EVERY_HOURS);
    now = value.account;
    return { earned: value.earned, proven: true, missing };
  });
};

export const forecastResearch = (
  {
    account,
    multiplier,
    additiveMeasured,
    squares,
    lensesStay = false,
    finds = [],
  }: ForecastInput,
  length = HORIZON_DAYS
): ResearchForecast => {
  const planned = (lensesStay ? playLeftDays : playPlannedDays)(
    { account: { ...account, squares }, multiplier },
    length,
    { finds }
  );
  const missing = new Set<ResearchBonus>();
  const days: ForecastDay[] = [{ planned: 0, leftAlone: 0 }];
  let alone = account;
  for (const day of planned) {
    const played = playForward(alone, multiplier, PLAN_EVERY_HOURS);
    alone = played.value.account;
    const last = days.at(-1)!;
    days.push({
      planned: last.planned + day.earned,
      leftAlone: last.leftAlone + played.value.earned,
    });
    for (const bonus of [...played.missing, ...day.missing]) {
      missing.add(bonus);
    }
  }
  const { planned: withPlans, leftAlone } = days.at(-1)!;
  return {
    days,
    ...landmarksOf(days),
    gain: leftAlone > 0 ? withPlans / leftAlone - 1 : null,
    proven: planned.every(({ proven }) => proven),
    additiveMeasured,
    missing: [...missing],
  };
};
