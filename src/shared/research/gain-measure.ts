/**
 * What the game really paid from Save to Save, and what the Untouched layout
 * would have earned in the same paid hours (#422, #399). The first half of
 * `gain.ts`, which judges it.
 */
import type { GridShape } from "@/types/research";
import { outsideOf } from "./additive-part";
import type { ResearchCycleSummary } from "./cycle-summary";
import { assumedMultiplier, type Find } from "./lens-plan";
import {
  expPerHour,
  insightGained,
  insightPerHour,
  type OutsideMultiplier,
  paidSecondsBetween,
  playForward,
  type ResearchAccount,
  researchGained,
  type SavedAccount,
} from "./rules";

export const HOURS_PER_DAY = 24;
/** Closer than this share, two numbers are the same. */
export const SAME = 1e-6;
/** An EXP this much off the rate was not paid as shown. */
const MOST_OFF = 0.01;
/** Two measures closer than this share show no other bonus. */
const SAME_BONUSES = 0.001;
/** Insight that the two layouts do not explain, as a share. Above it a third
 *  one lay between the two Saves. */
const MOST_UNEXPLAINED = 0.05;

const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

// ── The Saves in turn ───────────────────────────────────────────────────────

export type ExtraSave = { saved: SavedAccount; shapes: GridShape[] };

export type Sample = ExtraSave & {
  /** Our clock, ms; that of the game for a Save without a Research Cycle. */
  at: number;
  /** The Research Cycle that began from it. */
  cycle: ResearchCycleSummary | null;
};

const isBehind = (a: ResearchAccount, b: ResearchAccount): boolean =>
  a.level < b.level || (a.level === b.level && a.exp < b.exp);

/** By the game's clock, which can lag ours by more than an hour. */
export const samplesOf = (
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
    /** Neither Save shows when the Insight rate changed, or by what. */
    | "roughly"
    /** No Insight EXP tells it. */
    | "clock";
};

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
  if (apart <= 1e-9 * aa * bb) {
    // The Monocles raise the same Observations in both. The moves come soon
    // after the first Save, so the second layout has it all.
    return {
      first: 0,
      second: all / rateB,
      told: Math.abs(rateA / rateB - 1) > SAME ? "roughly" : "insight",
    };
  }
  let [first, second] = [
    (ga * bb - gb * ab) / apart,
    (gb * aa - ga * ab) / apart,
  ];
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
};

/** The Research multiplier from outside Research where a Research Cycle read
 *  the rate on screen; null where none did. */
const outsidesOf = (samples: readonly Sample[]): (Outside | null)[] => {
  let known: OutsideMultiplier | null = null;
  return samples.map(({ saved, cycle }, i) => {
    if (!cycle || cycle.multiplier === null || cycle.rateAfter === null) {
      return null;
    }
    if (cycle.outside !== null) {
      known = cycle.outside;
      return { outside: known, measured: true };
    }
    const next = samples[i + 1]?.saved;
    const account =
      next?.character === saved.character
        ? movedTo(saved.account, next.account)
        : saved.account;
    return outsideOf(account, cycle.multiplier, known);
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
   *  the same bonuses from elsewhere. */
  rate: number;
  untouchedRate: number;
};

export type CountedHours = {
  /** No Save shows when the Insight rate changed, or by what. */
  roughly: number;
  byClock: number;
  /** Without a measured Additive part. */
  guessed: number;
  /** Before the first rate read on screen, or after the last. */
  unread: number;
};

export type Measured = {
  points: GainPoint[];
  counted: CountedHours;
  /** Times between two Saves that tell nothing, or that another character
   *  played. */
  notCounted: number;
  /** The Research multiplier the start is forecast with. */
  startOutside: OutsideMultiplier;
  finds: Find[];
  /** The times between two Saves with nothing changed: how many there are, and
   *  where the EXP paid is off the rate, with the share. */
  paidChecks: { checked: number; off: { at: number; by: number }[] };
};

export const measure = (samples: readonly Sample[]): Measured => {
  const [start] = samples as [Sample];
  const { character } = start.saved;
  const reads = outsidesOf(samples);
  let lastRead = reads[0] ?? null;
  let hours = 0;
  let earned = 0;
  let untouched = 0;
  let untouchedNow = start.saved.account;
  let notCounted = 0;
  let startOutside: OutsideMultiplier | null = null;
  const counted: CountedHours = {
    roughly: 0,
    byClock: 0,
    guessed: 0,
    unread: 0,
  };
  const finds: Find[] = [];
  const paidChecks: Measured["paidChecks"] = { checked: 0, off: [] };
  const points: GainPoint[] = [];

  const addPoint = (
    { at, saved }: Sample,
    outside: OutsideMultiplier
  ): void => {
    points.push({
      at,
      hours,
      earned,
      untouched,
      rate: expPerHour(saved.account, outside).value,
      untouchedRate: expPerHour(untouchedNow, outside).value,
    });
  };

  for (let i = 1; i < samples.length; i++) {
    const [from, to] = [samples[i - 1]!, samples[i]!];
    const [before, after] = [from.saved.account, to.saved.account];
    const isOurs = [from, to].every(
      ({ saved }) => saved.character === character
    );
    const gained = isOurs ? researchGained(before, after) : 0;
    const paid = isOurs && gained >= 0 ? paidHours(from.saved, to.saved) : null;
    const total = paid === null ? 0 : paid.first + paid.second;
    /** What the real layout should have earned in the time. */
    const expected = (outside: OutsideMultiplier): number => {
      const first = playForward(before, outside, paid?.first ?? 0).value;
      const second = playForward(
        movedTo(first.account, after),
        outside,
        paid?.second ?? 0
      ).value;
      return first.earned + second.earned;
    };
    /** Nothing ever read the rate: the EXP gained over the time paid gives it
     *  (ADR 0051). */
    const fromSaves = (): Outside => {
      const outside = assumedMultiplier(before, null);
      const guess = expected(outside);
      return {
        outside: {
          ...outside,
          otherFactors: guess > 0 && gained > 0 ? gained / guess : 1,
        },
        measured: false,
      };
    };
    const nextRead = reads.slice(i).find((read) => read !== null) ?? null;
    const old = lastRead ?? nextRead ?? fromSaves();
    const next = nextRead ?? old;
    startOutside ??= old.outside;
    if (i === 1) {
      addPoint(start, old.outside);
    }

    // ── When another bonus came, by the EXP ───────────────────────────────
    const [withOld, withNext] = [expected(old.outside), expected(next.outside)];
    const isSteady = isSameOutside(old.outside, next.outside);
    const newShare = isSteady
      ? 0
      : Math.min(
          1,
          Math.max(0, (gained - withOld) / (withNext - withOld || 1))
        );

    const foundAt = hours;
    if (paid === null) {
      notCounted++;
    } else {
      // The Untouched layout, for the same hours with the same bonuses.
      const bonusesAt = paid.first;
      const outsideAt = total * (1 - newShare);
      let played = 0;
      for (const until of [bonusesAt, outsideAt, total].sort((a, b) => a - b)) {
        const { value } = playForward(
          {
            ...untouchedNow,
            bonuses: (played < bonusesAt ? before : after).bonuses,
          },
          (played < outsideAt ? old : next).outside,
          until - played
        );
        untouchedNow = value.account;
        untouched += value.earned;
        played = until;
      }
      hours += total;
      earned += gained;
      counted.roughly += paid.told === "roughly" ? total : 0;
      counted.byClock += paid.told === "clock" ? total : 0;
      counted.guessed +=
        total *
        ((old.measured ? 0 : 1 - newShare) + (next.measured ? 0 : newShare));
      counted.unread += lastRead !== null && nextRead !== null ? 0 : total;
      if (
        reads[i - 1] &&
        reads[i] &&
        isSteady &&
        paid.told === "insight" &&
        paidSecondsBetween(from.saved, to.saved) !== null
      ) {
        paidChecks.checked++;
        const by = gained / withOld - 1;
        if (Math.abs(by) > MOST_OFF) {
          paidChecks.off.push({ at: to.at, by });
        }
      }
    }
    untouchedNow = { ...untouchedNow, bonuses: after.bonuses };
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
    lastRead = reads[i] ?? lastRead;
    addPoint(to, (reads[i] ?? (newShare > 0 ? next : old)).outside);
  }
  return {
    points,
    counted,
    notCounted,
    startOutside: startOutside!,
    finds,
    paidChecks,
  };
};
