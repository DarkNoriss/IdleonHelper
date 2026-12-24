/**
 * What Research Auto really earned against the Untouched layout (#422, #399),
 * from the Saves its Research Cycles kept. Both sides get the same paid
 * hours, read off the Insight EXP gained, so a slow clock favours neither.
 * Pure and on plain data, for `scripts/research-gain.ts`; not on the page.
 */
import type { GridShape } from "@/types/research";
import { outsideOf } from "./additive-part";
import type { ResearchCycleSummary } from "./cycle-summary";
import { type ForecastDay, forecastResearch } from "./forecast";
import {
  assumedMultiplier,
  type Find,
  playPlannedDays,
  withFinds,
} from "./lens-plan";
import {
  expPerHour,
  expToNextLevel,
  insightPerHour,
  insightToNextLevel,
  type OutsideMultiplier,
  paidSecondsBetween,
  playForward,
  type ResearchAccount,
  type SavedAccount,
} from "./rules";
import { planLayout } from "./shape-plan";

/** Closer than this share, two layouts earned the same. */
const SAME = 1e-6;

/** Paid hours of the first verdict, on the rate, and of the final one, on the
 *  total. */
export const FIRST_VERDICT = 336;
export const FINAL_VERDICT = 720;
/** Hours read off the Insight EXP are not exact to the last digit. */
export const hasPassed = (hours: number, mark: number): boolean =>
  hours >= mark * (1 - SAME);
const TABLE_HOURS = [48, 168, FIRST_VERDICT, FINAL_VERDICT] as const;

/** More than this off is a changed formula, or an EXP not paid as shown. */
const MOST_OFF = 0.01;
/** The total may be this much below the forecast. */
const MOST_BEHIND_FORECAST = 0.1;
/** Days without a Research Cycle that a verdict stands, in any 30. */
const MOST_IDLE_DAYS = 3;
const IDLE_WINDOW_DAYS = 30;
/** Two measures closer than this share show no other bonus. */
const SAME_BONUSES = 0.001;
/** Insight that the two layouts do not explain, as a share. Above it a third
 *  one lay between the two Saves. */
const MOST_UNEXPLAINED = 0.05;

const DAY_MS = 24 * 60 * 60_000;
const HOURS_PER_DAY = 24;

const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

// ── The Saves in turn ───────────────────────────────────────────────────────

export type ExtraSave = { saved: SavedAccount; shapes: GridShape[] };

type Sample = ExtraSave & {
  /** Our clock, ms; that of the game for a Save without a Research Cycle. */
  at: number;
  /** The Research Cycle that began from it. */
  cycle: ResearchCycleSummary | null;
};

const isBehind = (a: ResearchAccount, b: ResearchAccount): boolean =>
  a.level < b.level || (a.level === b.level && a.exp < b.exp);

/** By the game's clock, which can lag ours by more than an hour. */
const samplesOf = (
  cycles: readonly ResearchCycleSummary[],
  saves: readonly ExtraSave[]
): Sample[] => {
  const all: Sample[] = [
    ...saves.map((save) => ({
      ...save,
      at: (save.saved.clock ?? 0) * 1000,
      cycle: null,
    })),
    ...cycles.map((cycle) => ({
      saved: cycle.saved,
      shapes: cycle.shapes,
      at: cycle.start,
      cycle,
    })),
  ].sort(
    (a, b) =>
      (a.saved.clock ?? a.at / 1000) - (b.saved.clock ?? b.at / 1000) ||
      a.at - b.at
  );
  const kept: Sample[] = [];
  for (const sample of all) {
    // After a Game restart the game can be back at an older Save: what was
    // earned since then is lost, and its time is played again.
    while (
      kept.length > 1 &&
      kept.at(-1)!.saved.character === sample.saved.character &&
      isBehind(sample.saved.account, kept.at(-1)!.saved.account)
    ) {
      kept.pop();
    }
    kept.push(sample);
  }
  return kept;
};

// ── The time paid between two Saves ─────────────────────────────────────────

type PaidHours = {
  /** With the layout of the first Save, then with that of the second. */
  first: number;
  second: number;
  told:
    | "insight"
    /** The Lenses also lay in a way that neither Save shows. */
    | "roughly"
    /** No Insight EXP tells it. */
    | "clock";
};

const insightGained = (
  { observations: before }: ResearchAccount,
  { observations: after }: ResearchAccount
): number[] =>
  after.map((is, o) => {
    const was = before[o];
    if (was === undefined) {
      return 0;
    }
    let total = is.insightExp - was.insightExp;
    for (let level = was.insightLevel; level < is.insightLevel; level++) {
      total += insightToNextLevel(o, level);
    }
    return total;
  });

/**
 * A Research Cycle moves the Lenses soon after its Save, so two layouts were
 * paid between it and the next. Each gives every Observation its own Insight
 * rate, and the hours of each are those that fit what the Observations gained.
 */
const paidHours = (
  before: SavedAccount,
  after: SavedAccount
): PaidHours | null => {
  const [a, b] = [
    insightPerHour(before.account),
    insightPerHour(after.account),
  ];
  const gained = insightGained(before.account, after.account);
  const all = sum(gained);
  const rateA = sum(a.value);
  const rateB = sum(b.value);
  if (
    a.missing.length > 0 ||
    b.missing.length > 0 ||
    rateA <= 0 ||
    rateB <= 0 ||
    all <= 0
  ) {
    if (before.clock === null || after.clock === null) {
      return null;
    }
    const hours = (after.clock - before.clock) / 3600;
    return hours >= 0 ? { first: 0, second: hours, told: "clock" } : null;
  }
  const rows = gained.map((gain, o) => ({
    gain,
    a: a.value[o] ?? 0,
    b: b.value[o] ?? 0,
  }));
  type Row = (typeof rows)[number];
  const dot = (x: keyof Row, y: keyof Row): number =>
    sum(rows.map((row) => row[x] * row[y]));
  const [aa, bb, ab] = [dot("a", "a"), dot("b", "b"), dot("a", "b")];
  const [ga, gb] = [dot("gain", "a"), dot("gain", "b")];
  const apart = aa * bb - ab * ab;
  // The Monocles strengthen the same Observations in both: the move came soon
  // after the first Save, so the second layout has it all.
  let [first, second] =
    apart <= 1e-9 * aa * bb
      ? [0, all / rateB]
      : [(ga * bb - gb * ab) / apart, (gb * aa - ga * ab) / apart];
  if (first < 0) {
    [first, second] = [0, gb / bb];
  } else if (second < 0) {
    [first, second] = [ga / aa, 0];
  }
  const unexplained = sum(
    rows.map((row) => Math.abs(row.gain - first * row.a - second * row.b))
  );
  return unexplained > MOST_UNEXPLAINED * all
    ? { first: 0, second: all / ((rateA + rateB) / 2), told: "roughly" }
    : { first, second, told: "insight" };
};

// ── What is really earned, and by the Untouched layout ──────────────────────

const levelsCost = (from: number, to: number): number => {
  let cost = 0;
  for (let level = from; level < to; level++) {
    cost += expToNextLevel(level);
  }
  return cost;
};

/** The rise of Research EXP, with what the levels on the way cost. */
const reallyEarned = (before: ResearchAccount, after: ResearchAccount) =>
  levelsCost(before.level, after.level) + after.exp - before.exp;

/** An account with the layout of a later Save, but its own Insight. */
const movedTo = (
  account: ResearchAccount,
  { squares, lenses, bonuses, observations }: ResearchAccount
): ResearchAccount => ({
  ...account,
  squares,
  lenses,
  bonuses,
  observations: account.observations.map((observation, o) => ({
    ...observation,
    found: observations[o]?.found ?? observation.found,
  })),
});

type Outside = {
  outside: OutsideMultiplier;
  /** Whether its Additive part is measured. */
  measured: boolean;
  /** Whether this Research Cycle read the rate it rests on. */
  read: boolean;
};

/** The Research multiplier from outside Research at the end of each Research
 *  Cycle: the last known one goes on. Null before the first. */
const outsidesOf = (samples: readonly Sample[]): (Outside | null)[] => {
  let known: Outside | null = null;
  return samples.map(({ saved, cycle }, i) => {
    if (cycle === null || cycle.multiplier === null) {
      known = known && { ...known, read: false };
      return known;
    }
    const read = cycle.rateAfter !== null;
    if (cycle.outside !== null) {
      known = { outside: cycle.outside, measured: true, read };
      return known;
    }
    const next = samples[i + 1]?.saved;
    const account =
      next?.character === saved.character
        ? movedTo(saved.account, next.account)
        : saved.account;
    const split = outsideOf(
      account,
      cycle.multiplier,
      known?.measured ? known.outside : null
    );
    known = { ...split, read };
    return known;
  });
};

const isSameOutside = (a: OutsideMultiplier, b: OutsideMultiplier): boolean =>
  Math.abs(
    ((100 + b.otherAdditive) * b.otherFactors) /
      ((100 + a.otherAdditive) * a.otherFactors) -
      1
  ) <= SAME_BONUSES;

/** One Save, with all that was paid from the start until it. */
export type GainPoint = {
  at: number;
  hours: number;
  earned: number;
  untouched: number;
  /** Research EXP per hour of the layout in it, and of the Untouched one, with
   *  the same Research multiplier from outside. */
  rate: number;
  untouchedRate: number;
};

export type CountedHours = {
  /** The Lenses also lay in a way that no Save shows. */
  roughly: number;
  byClock: number;
  /** Without a measured Additive part. */
  guessed: number;
};

type Measured = {
  points: GainPoint[];
  counted: CountedHours;
  /** Times between two Saves that tell nothing, or that another character
   *  played. */
  notCounted: number;
  /** The Research multiplier the start is forecast with. */
  startOutside: OutsideMultiplier;
  finds: Find[];
  /** Where a paid EXP is off the rate with nothing changed, with the share. */
  paidOff: { at: number; by: number }[];
};

const measure = (samples: readonly Sample[]): Measured => {
  const [start] = samples as [Sample];
  const outsides = outsidesOf(samples);
  const firstKnown = outsides.find((outside) => outside !== null) ?? null;
  const fallback: Outside = firstKnown ?? {
    outside: assumedMultiplier(start.saved.account, null),
    measured: false,
    read: false,
  };
  let startOutside: OutsideMultiplier | null = null;
  let last: OutsideMultiplier = fallback.outside;
  let untouchedNow = start.saved.account;
  let [hours, earned, untouched, notCounted] = [0, 0, 0, 0];
  const counted: CountedHours = { roughly: 0, byClock: 0, guessed: 0 };
  const finds: Find[] = [];
  const paidOff: Measured["paidOff"] = [];
  const points: GainPoint[] = [];

  const addPoint = ({ at, saved }: Sample): void => {
    points.push({
      at,
      hours,
      earned,
      untouched,
      rate: expPerHour(saved.account, last).value,
      untouchedRate: expPerHour(untouchedNow, last).value,
    });
  };
  /** Plays the Untouched layout on for the same hours. */
  const playOn = (played: number, outside: OutsideMultiplier): void => {
    const { value } = playForward(untouchedNow, outside, played);
    untouchedNow = value.account;
    untouched += value.earned;
  };

  addPoint(start);
  for (let i = 1; i < samples.length; i++) {
    const [from, to] = [samples[i - 1]!, samples[i]!];
    const [before, after] = [from.saved.account, to.saved.account];
    const character = start.saved.character;
    const gained = reallyEarned(before, after);
    const paid =
      from.saved.character === character &&
      to.saved.character === character &&
      gained >= 0
        ? paidHours(from.saved, to.saved)
        : null;
    const foundAt = hours;
    if (paid === null) {
      notCounted++;
    } else {
      const played = paid.first + paid.second;
      /** What the real layout should have earned in the time. */
      const expected = (outside: OutsideMultiplier): number => {
        const first = playForward(before, outside, paid.first).value;
        return (
          first.earned +
          playForward(movedTo(first.account, after), outside, paid.second).value
            .earned
        );
      };
      const was = outsides[i - 1] ?? null;
      const is = outsides[i] ?? was;
      if (was === null) {
        // Nothing read the rate yet: the EXP gained over the time paid gives
        // it (ADR 0051).
        const guess = expected(fallback.outside);
        const outside = {
          ...fallback.outside,
          otherFactors:
            fallback.outside.otherFactors *
            (guess > 0 && gained > 0 ? gained / guess : 1),
        };
        startOutside ??= outside;
        playOn(played, outside);
        last = outside;
        counted.guessed += fallback.measured ? 0 : played;
      } else {
        startOutside ??= was.outside;
        const now = is ?? was;
        const [low, high] = [expected(was.outside), expected(now.outside)];
        // Where another bonus came on the way, the EXP tells when.
        const share =
          Math.abs(high - low) <= SAME_BONUSES * low
            ? 0
            : Math.min(1, Math.max(0, (gained - low) / (high - low)));
        playOn(played * (1 - share), was.outside);
        playOn(played * share, now.outside);
        last = now.outside;
        counted.guessed +=
          (was.measured ? 0 : played * (1 - share)) +
          (now.measured ? 0 : played * share);
        const off = low > 0 ? gained / low - 1 : 0;
        if (
          was.read &&
          now.read &&
          paid.told === "insight" &&
          isSameOutside(was.outside, now.outside) &&
          paidSecondsBetween(from.saved, to.saved) !== null &&
          Math.abs(off) > MOST_OFF
        ) {
          paidOff.push({ at: to.at, by: off });
        }
      }
      hours += played;
      earned += gained;
      counted.roughly += paid.told === "roughly" ? played : 0;
      counted.byClock += paid.told === "clock" ? played : 0;
    }
    // A Research Cycle finds right after its Save; anyone else, by the next.
    after.observations.forEach(({ found }, observation) => {
      if (found && !before.observations[observation]?.found) {
        const byCycle = (from.cycle?.rollsUsed ?? 0) > 0;
        finds.push({
          observation,
          day: Math.floor((byCycle ? foundAt : hours) / HOURS_PER_DAY),
        });
      }
    });
    addPoint(to);
  }
  return {
    points,
    counted,
    notCounted,
    startOutside: startOutside ?? last,
    finds,
    paidOff,
  };
};

// ── Checks on the Research Cycles ───────────────────────────────────────────

/** Where the rates before and after a Research Cycle's moves do not fit the
 *  formula, with the share. A Save from before the last Cycle ended does not
 *  say what lay on screen, so it is no proof. */
const formulaOffIn = (
  cycles: readonly ResearchCycleSummary[]
): { at: number; by: number }[] =>
  cycles.flatMap(({ start, saved, found, rateBefore, outside }) => {
    const isOld = cycles.some(
      ({ start: other, end }) =>
        other < start && (saved.clock ?? 0) * 1000 < end
    );
    if (rateBefore === null || outside === null || isOld) {
      return [];
    }
    const finds = found.map((observation) => ({ observation, day: 0 }));
    const predicted = expPerHour(
      withFinds(saved.account, finds, 0),
      outside
    ).value;
    const by = predicted > 0 ? rateBefore / predicted - 1 : 0;
    return Math.abs(by) > MOST_OFF ? [{ at: start, by }] : [];
  });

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

/** The lines of the failure table (#399) that the kept Cycles can tell. */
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
  /** The start is a Save given beside the Cycles, before the first of them. */
  fromEarlier: boolean;
  cycles: { all: number; notDone: number };
  rows: GainRow[];
  verdicts: Verdict[];
  /** What applies at any time. */
  atOnce: FailureLine[];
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
  /** The forecast kept with the first Cycle's Research session. */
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
  const { points, counted, notCounted, startOutside, finds, paidOff } =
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
  const atStart = isKept ? kept.days : forecastResearch(input, days).days;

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
      ...formulaOffIn(cycles).map(
        (off) => ({ line: "formulaOff", ...off }) as const
      ),
      ...paidOff.map((off) => ({ line: "paidOff", ...off }) as const),
    ],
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
