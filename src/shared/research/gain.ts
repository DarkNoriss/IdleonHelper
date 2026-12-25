/**
 * What Research Auto really earned against the Untouched layout (#422, #399),
 * from the Saves its Research Cycles kept. Both sides get the same paid
 * hours, read off the Insight EXP gained, so a slow clock favours neither.
 * Pure and on plain data, for `scripts/research-gain.ts`; not on the page.
 */
import type { ResearchCycleSummary } from "./cycle-summary";
import { type ForecastDay, forecastResearch } from "./forecast";
import {
  type CountedHours,
  type ExtraSave,
  type GainPoint,
  HOURS_PER_DAY,
  measure,
  SAME,
  samplesOf,
} from "./gain-measure";
import { type Find, playPlannedDays } from "./lens-plan";
import { planLayout } from "./shape-plan";

/** Paid hours of the first verdict, on the rate, and of the final one, on the
 *  total. */
export const FIRST_VERDICT = 336;
export const FINAL_VERDICT = 720;
/** Hours read off the Insight EXP are not exact to the last digit. */
export const hasPassed = (hours: number, mark: number): boolean =>
  hours >= mark * (1 - SAME);
const TABLE_HOURS = [48, 168, FIRST_VERDICT, FINAL_VERDICT] as const;

/** The total may be this much below the forecast. */
const MOST_BEHIND_FORECAST = 0.1;
/** With more days without a Research Cycle than this in any 30, a verdict is
 *  not proven. */
const MOST_IDLE_DAYS = 3;
const IDLE_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

// ── Days without a Research Cycle ───────────────────────────────────────────

/** The start of a day where the player is, and of those after it. */
const dayOf = (at: number, later = 0): number => {
  const date = new Date(at);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + later
  ).getTime();
};

/** The whole days between the first Research Cycle and `until` with none. */
const idleDaysOf = (
  cycles: readonly ResearchCycleSummary[],
  until: number
): number[] => {
  if (cycles.length === 0) {
    return [];
  }
  const withCycle = new Set(cycles.map(({ start }) => dayOf(start)));
  const first = Math.min(...withCycle);
  const days: number[] = [];
  for (let i = 1; dayOf(first, i) < dayOf(until); i++) {
    const day = dayOf(first, i);
    if (!withCycle.has(day)) {
      days.push(day);
    }
  }
  return days;
};

const hasTooManyIdle = (days: readonly number[]): boolean =>
  days.some((day, i) => {
    const end = days[i + MOST_IDLE_DAYS];
    // Half a day of slack for a change to or from summer time.
    return end !== undefined && end - day < (IDLE_WINDOW_DAYS - 0.5) * DAY_MS;
  });

// ── The verdicts ────────────────────────────────────────────────────────────

/** The lines of the failure table (#399) that the kept Research Cycles can tell. */
export type FailureLine =
  /** At once. */
  | { line: "formulaOff"; at: number; by: number }
  | { line: "paidOff"; at: number; by: number }
  /** At the first verdict. */
  | { line: "rateBelow" }
  /** At both; not a failure by itself. */
  | { line: "belowForecast"; by: number }
  /** At the final one. */
  | { line: "totalNotAbove" }
  | { line: "investingDidNotPay"; neverLess: number };

export type Verdict = {
  verdict: "first" | "final";
  point: GainPoint;
  result: "passed" | "failed" | "unclear" | "notProven";
  lines: FailureLine[];
  idleDays: number[];
};

export type GainRow = {
  /** The mark it is the first Save after; null for the newest Save. */
  mark: number | null;
  point: GainPoint;
  /** All against the Untouched layout, as a share; null when that earned
   *  nothing. */
  gain: number | null;
  /** As forecast at the start. */
  forecast: number | null;
  /** Forecast again, with the Observations found on their days. */
  forecastWithFinds: number | null;
};

export type ResearchGain = {
  startedAt: number;
  /** The start is a Save given beside the Research Cycles, before the first of them. */
  fromEarlier: boolean;
  cycles: { all: number; notDone: number };
  rows: GainRow[];
  verdicts: Verdict[];
  /** What applies at any time. */
  atOnce: FailureLine[];
  /** How many Research Cycles with moves, and how many times between two Saves
   *  with nothing changed, could show one. */
  checked: { formula: number; paid: number };
  /** The share of real time that was paid; null when none passed. */
  paidShare: number | null;
  idleDays: number[];
  finds: Find[];
  counted: CountedHours;
  notCounted: number;
  /** Whether the forecast is the one kept at the start. */
  forecastKept: boolean;
};

const shareOf = (a: number, b: number): number | null =>
  b > 0 ? a / b - 1 : null;

/** What a forecast has the plans add by an hour, between the ends of days. */
const gainAt = (days: readonly ForecastDay[], hours: number): number | null => {
  const at = Math.min(hours / HOURS_PER_DAY, days.length - 1);
  const [from, to] = [days[Math.floor(at)], days[Math.ceil(at)]];
  if (from === undefined || to === undefined) {
    return null;
  }
  const between = (read: (day: ForecastDay) => number): number =>
    read(from) + (read(to) - read(from)) * (at - Math.floor(at));
  return shareOf(
    between(({ planned }) => planned),
    between(({ leftAlone }) => leftAlone)
  );
};

export type GainInput = {
  /** In any order. */
  cycles: readonly ResearchCycleSummary[];
  /** Raw Saves beside them: from before the first, and any on the way. */
  saves?: readonly ExtraSave[];
  /** The forecast kept with the first Research Cycle's session. */
  kept?: { days: ForecastDay[] } | null;
};

/** null without two Saves to compare. */
export const researchGain = ({
  cycles,
  saves = [],
  kept = null,
}: GainInput): ResearchGain | null => {
  const samples = samplesOf(cycles, saves);
  const [start] = samples;
  if (start === undefined || samples.length < 2) {
    return null;
  }
  const { points, counted, notCounted, startOutside, finds, paidChecks } =
    measure(samples);
  const newest = points.at(-1)!;

  // ── The forecasts, from the start ─────────────────────────────────────────
  const { account } = start.saved;
  const days = Math.max(1, Math.ceil(newest.hours / HOURS_PER_DAY));
  const planned = planLayout({
    account,
    multiplier: startOutside,
    shapes: start.shapes,
  });
  const input = {
    account,
    multiplier: startOutside,
    squares: planned.shapes.squares,
  };
  const again = forecastResearch({ ...input, finds }, days).days;
  const isKept = kept !== null && start.cycle !== null;
  const forecastAtStart = () =>
    // Without a find it is the one above.
    finds.length === 0 ? again : forecastResearch(input, days).days;
  const atStart = isKept ? kept.days : forecastAtStart();

  /** The gain of never earning less than today, as the one-use mode plans. */
  const neverLess = (hours: number): number | null => {
    let total = 0;
    const once = playPlannedDays(
      { ...input, account: { ...account, squares: input.squares } },
      days,
      { finds, by: "once" }
    ).map(({ earned }, day) => ({
      planned: (total += earned),
      leftAlone: again[day + 1]!.leftAlone,
    }));
    return gainAt([{ planned: 0, leftAlone: 0 }, ...once], hours);
  };

  const rowOf = (mark: number | null, point: GainPoint): GainRow => ({
    mark,
    point,
    gain: shareOf(point.earned, point.untouched),
    forecast: gainAt(atStart, point.hours),
    forecastWithFinds: gainAt(again, point.hours),
  });
  const rows = TABLE_HOURS.flatMap((mark) => {
    const point = points.find(({ hours }) => hasPassed(hours, mark));
    return point === undefined ? [] : [rowOf(mark, point)];
  });

  // ── The verdicts ──────────────────────────────────────────────────────────
  const verdictOf = (row: GainRow): Verdict => {
    const { point, gain, forecastWithFinds } = row;
    const isFinal = row.mark === FINAL_VERDICT;
    const lines: FailureLine[] = [];
    if (isFinal) {
      const least = neverLess(point.hours);
      if (point.earned <= point.untouched * (1 + SAME)) {
        lines.push({ line: "totalNotAbove" });
      } else if (gain !== null && least !== null && gain < least) {
        lines.push({ line: "investingDidNotPay", neverLess: least });
      }
    } else if (point.rate < point.untouchedRate * (1 - SAME)) {
      lines.push({ line: "rateBelow" });
    }
    const failed = lines.some(
      ({ line }) => line === "rateBelow" || line === "totalNotAbove"
    );
    if (gain !== null && forecastWithFinds !== null) {
      // As shares of the Untouched layout: a bonus from elsewhere raised both.
      const by = (1 + gain) / (1 + forecastWithFinds) - 1;
      if (by < -MOST_BEHIND_FORECAST) {
        lines.push({ line: "belowForecast", by });
      }
    }
    const idleDays = idleDaysOf(cycles, point.at);
    return {
      verdict: isFinal ? "final" : "first",
      point,
      result: hasTooManyIdle(idleDays)
        ? "notProven"
        : failed
          ? "failed"
          : lines.length > 0
            ? "unclear"
            : "passed",
      lines,
      idleDays,
    };
  };

  return {
    startedAt: start.at,
    fromEarlier: start.cycle === null,
    cycles: {
      all: cycles.length,
      notDone: cycles.filter(({ ended }) => ended !== "done").length,
    },
    rows: [...rows, rowOf(null, newest)],
    verdicts: rows
      .filter(({ mark }) => mark === FIRST_VERDICT || mark === FINAL_VERDICT)
      .map(verdictOf),
    atOnce: [
      ...cycles.flatMap(({ start: at, formulaOff }) =>
        formulaOff
          ? [
              {
                line: "formulaOff",
                at,
                by: formulaOff.read / formulaOff.predicted - 1,
              } as const,
            ]
          : []
      ),
      ...paidChecks.off.map((off) => ({ line: "paidOff", ...off }) as const),
    ],
    checked: {
      formula: cycles.filter(
        ({ formulaOff, lensesMoved, shapesMoved }) =>
          formulaOff !== undefined &&
          (formulaOff !== null || lensesMoved + shapesMoved > 0)
      ).length,
      paid: paidChecks.checked,
    },
    paidShare:
      newest.at > start.at
        ? (newest.hours * 60 * 60_000) / (newest.at - start.at)
        : null,
    idleDays: idleDaysOf(cycles, newest.at),
    finds,
    counted,
    notCounted,
    forecastKept: isKept,
  };
};
