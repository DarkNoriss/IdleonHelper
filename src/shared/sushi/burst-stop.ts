/**
 * The two-Burst stop (ADR 0048, #356): under the Fill hold a held Burst
 * stops at the end of the plan where its own lift Progress so far plus the
 * next Burst's forecast lift Progress is highest. Played to its last plan, a
 * held Burst climbs the whole staircase and Merges its top into singles the
 * Tier limit keeps from pairing, so the next Burst climbs from the Cook band
 * to about T50 and stops.
 *
 * Eight next-Burst forecasts take seconds on a full Board, so Auto asks the
 * planning worker for the stop while the Burst plays (ADR 0014).
 */
import { arrangementOrder } from "./arrange";
import type { Board, SushiContext } from "./board";
import { type BurstForecast, cookedFull, HOLD_BUDGET, planBurst } from "./hold";
import { type Budget, comboObjective, type PlanStep } from "./planner";
import { planPark } from "./sort";

/** Only the last 8 plan ends are weighed (ADR 0048). */
export const STOP_PLAN_ENDS = 8;

/** Progress a step's Wind lifts add: `2^(from-1)` each. */
export const liftProgress = (
  steps: readonly Pick<PlanStep, "lifts">[]
): number =>
  steps.reduce(
    (sum, s) => sum + s.lifts.reduce((n, l) => n + 2 ** (l.from - 1), 0),
    0
  );

/** One plan end of the forecast Burst: what a stop there leaves. */
export type PlanEnd = {
  /** Plans played by then, from 1. */
  readonly plans: number;
  readonly board: Board;
  readonly context: SushiContext;
  /** The Burst's lift Progress up to this end. */
  readonly progress: number;
};

/** The last `STOP_PLAN_ENDS` plan ends of a forecast Burst, in order. */
export const planEndsOf = (
  forecast: Pick<BurstForecast, "steps" | "planEnds">,
  start: SushiContext
): PlanEnd[] => {
  const ends: PlanEnd[] = [];
  let progress = 0;
  let from = 0;
  for (const [i, to] of forecast.planEnds.entries()) {
    progress += liftProgress(forecast.steps.slice(from, to));
    from = to;
    if (i < forecast.planEnds.length - STOP_PLAN_ENDS) {
      continue;
    }
    const last = forecast.steps[to - 1];
    ends.push({
      plans: i + 1,
      board: last?.prediction ?? forecast.steps[0]!.prediction,
      context: last?.context ?? start,
      progress,
    });
  }
  return ends;
};

/**
 * The next Burst after a stop at `end`: its Board cooked full at the Cook
 * tier with no Cook bonus, put in the
 * descending Arrangement, played Combo first under `budget`; its lift
 * Progress.
 */
export const nextBurstProgress = (
  end: Pick<PlanEnd, "board" | "context">,
  cookTier: number,
  budget: Budget = HOLD_BUDGET
): number => {
  const filled = cookedFull(end.board, cookTier);
  const arranged =
    planPark(filled, end.context, arrangementOrder(filled, "descending")).at(-1)
      ?.prediction ?? filled;
  return liftProgress(
    planBurst(arranged, end.context, () => comboObjective(), budget).steps
  );
};

/** One plan end as the stop weighs it. */
export type StopEnd = {
  readonly plans: number;
  /** This Burst's lift Progress up to the end. */
  readonly now: number;
  /** The next Burst's forecast lift Progress after a stop there. */
  readonly next: number;
};

export type BurstStop = {
  /** The plans to play: the Burst stops after this many. */
  readonly plans: number;
  /** The forecast Burst's plans. */
  readonly of: number;
  /** The end picked and the Burst's last end, as weighed. */
  readonly picked: StopEnd;
  readonly full: StopEnd;
};

export type BurstStopInputs = {
  /** The forecast Burst's plan ends, in order (`planEndsOf`). */
  readonly ends: readonly PlanEnd[];
  readonly cookTier: number;
  readonly budget?: Budget;
};

/**
 * Where a held Burst stops: the plan end, of the last `STOP_PLAN_ENDS`, where
 * its lift Progress plus the next Burst's forecast is highest; a tie goes to
 * the longer Burst. Null when the forecast has fewer than two plans: there
 * is nothing to cut.
 */
export const burstStop = (
  inputs: BurstStopInputs,
  next: (end: PlanEnd) => number = (end) =>
    nextBurstProgress(end, inputs.cookTier, inputs.budget)
): BurstStop | null => {
  const ends = inputs.ends.slice(-STOP_PLAN_ENDS);
  const last = ends.at(-1);
  if (last === undefined || ends.length < 2) {
    return null;
  }
  const weighed: StopEnd[] = ends.map((end) => ({
    plans: end.plans,
    now: end.progress,
    next: next(end),
  }));
  let picked = weighed.at(-1)!;
  // Longest first, and only a higher sum moves the stop: a tie stays longer.
  for (const end of weighed.toReversed()) {
    if (end.now + end.next > picked.now + picked.next) {
      picked = end;
    }
  }
  return {
    plans: picked.plans,
    of: last.plans,
    picked,
    full: weighed.at(-1)!,
  };
};
