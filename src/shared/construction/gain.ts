/**
 * What Construction Auto gained (#523, by the ways of #479): each rate against
 * the Untouched board with the levels and bonuses of the same moment, weighted
 * by the time between Construction Cycles, and the three together by the
 * weights each board was laid for. Worked out from the summaries alone.
 */
import { nextLevelNeed } from "./buildings";
import type { ConstructionCycleSummary } from "./cycle-summary";
import { type GoalWeights, MEASURED_FOR, scoreRates } from "./goal";
import type { Rates } from "./rules";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

export const FIRST_DAYS = 7;
export const LAST_DAYS = 30;
export const ULTI_COGS = 1000;
/** Below that the hunt is asked about (ADR 0062). */
export const LEAST_FLAGGY = 2;
/** Levels in 30 days with all the salts there, by the model of #471. */
export const MODEL_LEVELS = 85;
/** Of the last verdict's days. */
export const MOST_OFF_DAYS = 3;
/** It comes every 4 hours. A longer wait for the Queue is no pause yet. */
const REGULAR_MS = 4 * HOUR_MS;
const PAUSE_MS = 2 * REGULAR_MS;
/** A verdict needs the rates of that much of its time. */
const LEAST_KNOWN = 0.9;
/** How far the progress may be from rate times time, and two rates that count
 *  as one. */
export const TOLERANCE = 0.01;
/** With less time between two Saves, seconds count. */
const LEAST_CHECK_HOURS = 0.25;

const RATES = ["buildRate", "constructionExp", "flaggyRate"] as const;

// ── The rates ───────────────────────────────────────────────────────────────

export type Measured = {
  /** Null without a time whose rates are known. */
  gain: {
    /** What the rates gave against what the Untouched board would have: 1.5
     *  is half as much again. */
    times: Rates;
    /** Of the three together, 0.01 is 1%. */
    together: number;
  } | null;
  hours: number;
  /** Of those, the ones whose rates no summary says. */
  unknownHours: number;
  /** Without a Construction Cycle where one was to be expected. */
  offHours: number;
};

type Period = {
  from: number;
  to: number;
  rates: Rates | null;
  untouched: Rates | null;
  weights: GoalWeights | null;
};

/** What the board gave from the end of each Cycle to that of the next. */
const periodsOf = (cycles: readonly ConstructionCycleSummary[]): Period[] => {
  let weights = cycles.find((cycle) => cycle.weights !== null)?.weights ?? null;
  return cycles.slice(1).map((next, i) => {
    const cycle = cycles[i]!;
    weights = cycle.weights ?? weights;
    return {
      from: cycle.end,
      to: next.end,
      rates: cycle.rates?.after ?? next.rates?.before ?? null,
      untouched: cycle.rates?.untouched ?? next.rates?.untouched ?? null,
      weights,
    };
  });
};

const measure = (periods: readonly Period[], until: number): Measured => {
  let known = 0;
  let unknown = 0;
  let off = 0;
  let score = 0;
  const had: Rates = { buildRate: 0, constructionExp: 0, flaggyRate: 0 };
  const untouchedHad: Rates = { ...had };
  for (const { from, to, rates, untouched, weights } of periods) {
    const ms = Math.min(to, until) - from;
    if (ms <= 0) {
      continue;
    }
    if (ms > PAUSE_MS) {
      off += ms - REGULAR_MS;
    }
    if (rates === null || untouched === null || weights === null) {
      unknown += ms;
      continue;
    }
    known += ms;
    score += ms * (scoreRates(weights, rates) - scoreRates(weights, untouched));
    for (const rate of RATES) {
      had[rate] += ms * rates[rate];
      untouchedHad[rate] += ms * untouched[rate];
    }
  }
  const times = (rate: keyof Rates): number =>
    untouchedHad[rate] === 0
      ? had[rate] === 0
        ? 1
        : Infinity
      : had[rate] / untouchedHad[rate];
  return {
    gain:
      known === 0
        ? null
        : {
            times: {
              buildRate: times("buildRate"),
              constructionExp: times("constructionExp"),
              flaggyRate: times("flaggyRate"),
            },
            together: Math.exp(score / known) - 1,
          },
    hours: (known + unknown) / HOUR_MS,
    unknownHours: unknown / HOUR_MS,
    offHours: off / HOUR_MS,
  };
};

// ── The check of rate times time ────────────────────────────────────────────

export type Filling =
  | { kind: "flag"; slot: number }
  | { kind: "building"; building: number };

export type FillingCheck = {
  /** How often something was compared between two Saves. */
  compared: number;
  /** All of it: what was there against rate times time, less 1; the furthest
   *  one kind of thing was. Null when nothing was compared. */
  off: { flags: number | null; buildings: number | null };
  /** The single ones further off than 1%. */
  wrong: { what: Filling; at: number; by: number }[];
  /** Left out, as its rate or level changed in the Cycle between, or is not
   *  known. */
  leftOut: number;
  /** What was full: left out too. `lostHours` is how long nothing more came of
   *  it, by its rate; null when that is unknown. */
  full: { what: Filling; lostHours: number | null }[];
};

const isSameRate = (rates: readonly number[]): boolean =>
  Math.min(...rates) > 0 &&
  Math.max(...rates) / Math.min(...rates) - 1 <= TOLERANCE;

const keyOf = (what: Filling, level: number | null): string =>
  what.kind === "flag" ? `flag ${what.slot}` : `${what.building} at ${level}`;

/** One thing at two Saves, with a Cycle after the first. */
type Compared = {
  what: Filling;
  level: number | null;
  need: number | null;
  before: number | null;
  after: number | null;
  /** At the first Save, after the Cycle and at the second. */
  perHour: (number | null | undefined)[];
};

const comparedOf = (
  cycle: ConstructionCycleSummary,
  next: ConstructionCycleSummary
): Compared[] => [
  ...next.flags.map((flag): Compared => {
    const was = cycle.flags.find(({ slot }) => slot === flag.slot);
    const left = cycle.leaves?.flags.find(({ slot }) => slot === flag.slot);
    return {
      what: { kind: "flag", slot: flag.slot },
      level: null,
      need: flag.price,
      before: was?.filled ?? null,
      after: flag.filled,
      perHour: [was?.perHour, left?.perHour, flag.perHour],
    };
  }),
  ...next.saved.buildings.map((building): Compared => {
    const isSame = (one: { building: number; level: number | null }) =>
      one.building === building.building && one.level === building.level;
    const was = cycle.saved.buildings.find(isSame);
    const left = cycle.leaves?.buildings.find(isSame);
    return {
      what: { kind: "building", building: building.building },
      level: building.level,
      need:
        building.level === null
          ? null
          : nextLevelNeed(building.building, building.level),
      before: was?.progress ?? null,
      after: building.progress,
      perHour: [was?.perHour, left?.perHour, building.perHour],
    };
  }),
];

const checkFillings = (
  cycles: readonly ConstructionCycleSummary[]
): FillingCheck => {
  const sums = {
    flag: { came: 0, expected: 0 },
    building: { came: 0, expected: 0 },
  };
  const wrong: FillingCheck["wrong"] = [];
  const full = new Map<string, FillingCheck["full"][number]>();
  let compared = 0;
  let leftOut = 0;
  for (const [i, next] of cycles.slice(1).entries()) {
    const cycle = cycles[i]!;
    const [from, to] = [cycle.saved.gameClock, next.saved.gameClock];
    const hours = from === null || to === null ? null : (to - from) / 3600;
    // The same Save twice, or nearly.
    if (hours !== null && hours < LEAST_CHECK_HOURS) {
      continue;
    }
    for (const one of comparedOf(cycle, next)) {
      const { what, level, need, before, after } = one;
      const perHour = one.perHour.filter((rate) => rate != null);
      const last = one.perHour.at(-1);
      if (need !== null && after !== null && after >= need) {
        // The last Save that shows it has the most.
        full.set(keyOf(what, level), {
          what,
          lostHours: last ? (after - need) / last : null,
        });
        continue;
      }
      if (
        hours === null ||
        before === null ||
        after === null ||
        perHour.length < 3 ||
        !isSameRate(perHour)
      ) {
        leftOut++;
        continue;
      }
      // Levels gained between the two raise the rate a little.
      const expected = ((perHour[1]! + perHour[2]!) / 2) * hours;
      const came = after - before;
      compared++;
      // In hours, as one Building takes more than all the others together.
      sums[what.kind].came += (came / expected) * hours;
      sums[what.kind].expected += hours;
      const by = came / expected - 1;
      if (Math.abs(by) > TOLERANCE) {
        wrong.push({ what, at: next.start, by });
      }
    }
  }
  const offOf = ({ came, expected }: { came: number; expected: number }) =>
    expected === 0 ? null : came / expected - 1;
  return {
    compared,
    off: { flags: offOf(sums.flag), buildings: offOf(sums.building) },
    wrong,
    leftOut,
    full: [...full.values()],
  };
};

// ── Counts ──────────────────────────────────────────────────────────────────

export type GainCounts = {
  cycles: number;
  /** Failed in a part, frozen or stopped. */
  notDone: number;
  finished: number;
  paid: number;
  slotsOpened: number;
  jewelCogs: number;
  /** Nooby, Decent, Superb, Ulti. */
  byMaker: number[];
  /** Jewel or Ulti Cogs that could not be told apart. */
  unknownCogs: number;
  trashed: number;
  drags: number;
  lostDrags: number;
  /** How often the totals were not those of the rules. */
  formulaOff: number;
  /** The salts that were short in some Cycle, 1 to 6. */
  saltsShort: number[];
  /** Trimmed slots held by Full Buildings. */
  fullHeldHours: number;
};

const countAll = (cycles: readonly ConstructionCycleSummary[]): GainCounts => {
  const sum = (of: (cycle: ConstructionCycleSummary) => number): number =>
    cycles.reduce((all, cycle) => all + of(cycle), 0);
  return {
    // A Hunt round is none, though what it did counts.
    cycles: sum(({ hunt }) => Number(hunt === undefined)),
    notDone: sum(({ ended, hunt }) =>
      Number(hunt === undefined && ended !== "done")
    ),
    finished: sum(({ finished }) => finished.length),
    paid: sum(({ paid }) => paid.length),
    slotsOpened: sum(({ opened }) => opened.length),
    jewelCogs: sum(({ collected }) => collected.jewel),
    byMaker: [0, 1, 2, 3].map((maker) =>
      sum(({ collected }) => collected.byMaker[maker] ?? 0)
    ),
    unknownCogs: sum(({ collected }) => collected.unknown),
    trashed: sum(({ trashed }) => trashed),
    drags: sum(({ drags }) => drags),
    lostDrags: sum(({ lost }) => lost),
    formulaOff: sum(({ off }) => Number(off.length > 0)),
    saltsShort: [
      ...new Set(
        cycles.flatMap(({ missingSalts }) =>
          missingSalts.map(({ salt }) => salt)
        )
      ),
    ].sort((a, b) => a - b),
    fullHeldHours:
      sum(({ fullHeld }) => fullHeld.reduce((ms, one) => ms + one.ms, 0)) /
      HOUR_MS,
  };
};

// ── The verdicts ────────────────────────────────────────────────────────────

export type Reason =
  /** Not that far yet; `left` is in days or Ulti Cogs. */
  | { kind: "tooEarly"; left: number }
  | { kind: "ratesUnknown" }
  | { kind: "wasOff"; days: number }
  | { kind: "notAbove"; together: number }
  | { kind: "above"; together: number }
  | { kind: "fewLevels"; levels: number }
  /** Few levels, but salts were short: that says nothing. */
  | { kind: "saltsShort"; levels: number }
  | { kind: "flaggy"; times: number; of: FlaggyOf }
  /** No failure, but a question to the supervisor. */
  | { kind: "askAboutHunt"; times: number; of: FlaggyOf }
  /** No board was measured from then on, nor one laid for the Flaggy rate. */
  | { kind: "flaggyNotMeasured" };

/** Which board the hunt is judged by: the one `auto` measures on (ADR 0082),
 *  or the laid one where the summary has no measure. */
export type FlaggyOf = "measured" | "laid";

export type Verdict = {
  of: "7 days" | "1,000 Ulti Cogs" | "30 days";
  result: "passed" | "failed" | "not proven";
  why: Reason[];
};

const early = (left: number): Pick<Verdict, "result" | "why"> => ({
  result: "not proven",
  why: [{ kind: "tooEarly", left }],
});

const ratesVerdict = ({
  gain,
  hours,
  unknownHours,
}: Measured): Pick<Verdict, "result" | "why"> =>
  gain === null || unknownHours > (1 - LEAST_KNOWN) * hours
    ? { result: "not proven", why: [{ kind: "ratesUnknown" }] }
    : gain.together > 0
      ? {
          result: "passed",
          why: [{ kind: "above", together: gain.together }],
        }
      : {
          result: "failed",
          why: [{ kind: "notAbove", together: gain.together }],
        };

const ultiVerdict = (
  cycles: readonly ConstructionCycleSummary[]
): Pick<Verdict, "result" | "why"> => {
  let ultis = 0;
  let weights: GoalWeights | null = null;
  let isNotJudged = false;
  for (const cycle of cycles) {
    const { collected, measured, rates } = cycle;
    ultis += collected.byMaker[3] ?? 0;
    // Without a plan the board of the last one lies there.
    weights = cycle.weights ?? weights;
    if (ultis < ULTI_COGS || rates === null) {
      continue;
    }
    const laidFor = weights?.flaggyRate ?? 0;
    if (!measured && laidFor < MEASURED_FOR.flaggyRate) {
      isNotJudged = true;
      continue;
    }
    const flaggy = measured?.flaggyRate ?? rates.after?.flaggyRate;
    if (flaggy === undefined) {
      continue;
    }
    const times = flaggy / rates.untouched.flaggyRate;
    const of = measured ? "measured" : "laid";
    return times >= LEAST_FLAGGY
      ? { result: "passed", why: [{ kind: "flaggy", times, of }] }
      : { result: "not proven", why: [{ kind: "askAboutHunt", times, of }] };
  }
  return ultis < ULTI_COGS
    ? early(ULTI_COGS - ultis)
    : {
        result: "not proven",
        why: [{ kind: isNotJudged ? "flaggyNotMeasured" : "ratesUnknown" }],
      };
};

const lastVerdict = (
  measured: Measured,
  { paid, saltsShort }: GainCounts
): Pick<Verdict, "result" | "why"> => {
  const offDays = measured.offHours / 24;
  if (offDays > MOST_OFF_DAYS) {
    return { result: "not proven", why: [{ kind: "wasOff", days: offDays }] };
  }
  const { result, why } = ratesVerdict(measured);
  if (paid >= MODEL_LEVELS / 2) {
    return { result, why };
  }
  return saltsShort.length > 0
    ? { result, why: [...why, { kind: "saltsShort", levels: paid }] }
    : {
        result: "failed",
        why: [...why, { kind: "fewLevels", levels: paid }],
      };
};

export type ConstructionGain = {
  from: number;
  to: number;
  measured: Measured;
  check: FillingCheck;
  counts: GainCounts;
  verdicts: Verdict[];
};

/** Null with fewer than two Construction Cycles. */
export const constructionGain = (
  given: readonly ConstructionCycleSummary[]
): ConstructionGain | null => {
  const cycles = [...given].sort((a, b) => a.start - b.start);
  const [first] = cycles;
  const last = cycles.at(-1);
  if (cycles.length < 2 || !first || !last) {
    return null;
  }
  const from = first.end;
  const to = last.end;
  const periods = periodsOf(cycles);
  /** A verdict on the first days, once they are over. */
  const after = (
    days: number,
    decide: (
      measured: Measured,
      counts: GainCounts
    ) => Pick<Verdict, "result" | "why">
  ): Pick<Verdict, "result" | "why"> => {
    const until = from + days * DAY_MS;
    return to < until
      ? early((until - to) / DAY_MS)
      : decide(
          measure(periods, until),
          countAll(cycles.filter(({ start }) => start <= until))
        );
  };
  return {
    from,
    to,
    measured: measure(periods, to),
    check: checkFillings(cycles),
    counts: countAll(cycles),
    verdicts: [
      { of: "7 days", ...after(FIRST_DAYS, ratesVerdict) },
      { of: "1,000 Ulti Cogs", ...ultiVerdict(cycles) },
      { of: "30 days", ...after(LAST_DAYS, lastVerdict) },
    ],
  };
};
