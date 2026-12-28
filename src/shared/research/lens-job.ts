/**
 * What the `lenses` mode asks its planning worker (#411, ADR 0014): the
 * layout, the drags to it, and what the Research screen should say after each.
 */
import type { Lens, LensKind } from "@/types/research";
import { isOutOfReach, type LensStep, lensSteps, played } from "./lens-moves";
import { PLAN_MULTIPLIER, withLoosePlaced } from "./lens-plan";
import {
  insightPerHour,
  lensesPerObservation,
  lensSum,
  neighbours,
  openObservations,
  type PlacedLens,
  type ResearchAccount,
} from "./rules";
import { OBSERVATIONS } from "./tables";
import { planWeekLenses } from "./week-plan";

/** From here the game writes a short form, "1.23B": too few digits to check. */
export const MOST_DIGITS = 1e9;

/** A line on the Research screen and what it should say, all whole numbers. */
export type LineCheck = {
  /** "total": "CURRENT RESEARCH", with the mouse on no Observation. */
  line: "research" | "insight" | "total";
  observation: number | null;
  before: number;
  after: number;
  /** With the Lens on no Observation at all. */
  gone: number;
};

export type CheckedStep = LensStep & {
  /** Tells whether the Lens did what the step wants; null when no line can. */
  arrives: LineCheck | null;
  /** The panel it leaves: whether it is still there. */
  leaves: LineCheck | null;
};

export type LensJobRequest = {
  account: ResearchAccount;
  /** The account's Lenses by slot, where they are now. */
  lenses: Lens[];
  /** The rate on screen divided by the Lenses' sum; null when it is not
   *  known, and then no line is predicted. */
  multiplier: number | null;
  /** Placed as it is, whatever it earns; null for the best layout over 7
   *  days. */
  layout: PlacedLens[] | null;
  /** Only places the Lenses that lie on no Observation; the rest stays. */
  onlyLoose?: boolean;
};

export type LensJob = {
  layout: PlacedLens[];
  steps: CheckedStep[];
  /** Research EXP per hour as the screen should show it; null when the
   *  multiplier is not known. */
  rateNow: number | null;
  rateAfter: number | null;
  /** Slots of the Lenses that no press on the Lens panel can take. */
  outOfReach: number[];
};

/** Whether a number on screen is the predicted one: within 0.01% and half of
 *  the last digit it shows. */
export const agrees = (read: number, predicted: number): boolean =>
  Math.abs(read - predicted) <= slackOf(predicted);

const slackOf = (predicted: number): number => Math.abs(predicted) * 1e-4 + 0.5;

export type Line = Pick<LineCheck, "line" | "observation">;

/** What a line says with the Lenses so. "Insight rate" is drawn with the
 *  Research multiplier on it, though it is paid without. */
const lineValue = (
  account: ResearchAccount,
  multiplier: number,
  { line, observation }: Line
): number => {
  if (line === "insight") {
    return Math.round(insightRate(account, multiplier, observation!));
  }
  return Math.round(
    (observation === null
      ? lensSum(account).value
      : panelSum(account, observation)) * multiplier
  );
};

/** What the "Research rate" of an Observation is, without the multiplier. A
 *  Kaleidoscope strengthens from where it is; Glasses elsewhere add nothing. */
export const panelSum = (
  account: ResearchAccount,
  observation: number
): number =>
  lensSum({
    ...account,
    lenses: account.lenses.filter(
      (lens) => lens.kind === "kaleidoscope" || lens.observation === observation
    ),
  }).value;

/** The "Insight rate" of an Observation on screen. */
export const insightRate = (
  account: ResearchAccount,
  multiplier: number,
  observation: number
): number => (insightPerHour(account).value[observation] ?? 0) * multiplier;

/** The total rate on screen of an account with these Lenses. */
export const totalRate = (
  account: ResearchAccount,
  multiplier: number
): number =>
  lineValue(account, multiplier, { line: "total", observation: null });

/** The lines to tell a Lens on an Observation by, the best first. */
const linesOf = (kind: LensKind, observation: number): Line[] => {
  const total: Line = { line: "total", observation: null };
  if (kind === "kaleidoscope") {
    return [
      total,
      ...neighbours(observation).flatMap((o): Line[] => [
        { line: "insight", observation: o },
        { line: "research", observation: o },
      ]),
    ];
  }
  return kind === "magnifyingGlass"
    ? [{ line: "research", observation }, total]
    : [{ line: "insight", observation }];
};

const canTell = (a: number, b: number): boolean =>
  Math.abs(a - b) > 2 * slackOf(Math.max(a, b));

/** What the lines on screen are worked out from. */
export type RateBasis = {
  account: ResearchAccount;
  /** null when it is not known, and then no line is predicted. */
  multiplier: number | null;
};

const isShown = (account: ResearchAccount, { observation }: Line): boolean =>
  observation === null ||
  (observation < openObservations(account) &&
    Boolean(account.observations[observation]?.found));

/**
 * A step with the lines that check it. `states` are the ways the Lenses can lie
 * now, one of them when that is known. A line is taken only when it says the
 * same in all of them.
 */
export const checkedStep = (
  { account, multiplier }: RateBasis,
  states: readonly (readonly Lens[])[],
  step: LensStep
): CheckedStep => {
  if (multiplier === null) {
    return { ...step, arrives: null, leaves: null };
  }
  const first = (
    observation: number | null,
    isTold: (check: LineCheck) => boolean
  ): LineCheck | null => {
    const lines = observation === null ? [] : linesOf(step.kind, observation);
    for (const line of lines.filter((one) => isShown(account, one))) {
      const [check, ...others] = states.map((now): LineCheck => {
        const value = (lenses: readonly Lens[]) =>
          lineValue({ ...account, lenses }, multiplier, line);
        return {
          ...line,
          before: value(now),
          after: value(played(now, step)),
          gone: value(
            now.map((lens, slot) =>
              slot === step.slot ? { ...lens, observation: null } : lens
            )
          ),
        };
      });
      if (
        check !== undefined &&
        others.every(
          ({ before, after, gone }) =>
            before === check.before &&
            after === check.after &&
            gone === check.gone
        ) &&
        Math.max(check.before, check.after) < MOST_DIGITS &&
        isTold(check)
      ) {
        return check;
      }
    }
    return null;
  };
  return {
    ...step,
    // The line must also tell the target from no Observation, or a lost drop
    // passes for one that arrived.
    arrives: first(
      step.to ?? step.from,
      ({ before, after: then, gone }) =>
        canTell(before, then) && (step.to === null || canTell(then, gone))
    ),
    leaves: first(step.from, ({ before, gone }) => canTell(before, gone)),
  };
};

/** A line and what it says when all went well. */
export type TellingLine = Line & { value: number };

/** A line that tells `good` from `bad`, best one of `known`, else one of the
 *  Observations given; null when none does. */
export const tellingLine = (
  { account, multiplier }: RateBasis,
  good: readonly Lens[],
  bad: readonly Lens[],
  known: Line,
  at: readonly { kind: LensKind; observation: number | null }[]
): TellingLine | null => {
  if (multiplier === null) {
    return null;
  }
  const lines = new Map(
    [
      { line: known.line, observation: known.observation },
      ...at.flatMap(({ kind, observation }) =>
        observation === null ? [] : linesOf(kind, observation)
      ),
    ].map((one) => [`${one.line} ${one.observation}`, one])
  );
  for (const line of [...lines.values()].filter((one) =>
    isShown(account, one)
  )) {
    const value = lineValue({ ...account, lenses: good }, multiplier, line);
    const other = lineValue({ ...account, lenses: bad }, multiplier, line);
    if (Math.max(value, other) < MOST_DIGITS && canTell(value, other)) {
      return { ...line, value };
    }
  }
  return null;
};

/**
 * The lines that show every Lens on its Observation: without any one of them
 * its line would read something else. `unproven` has the slots of the Lenses
 * that no line tells: only a Save shows where those are (#796).
 */
export const provingLines = (
  { account, multiplier }: RateBasis,
  lenses: readonly Lens[]
): { lines: TellingLine[]; unproven: number[] } => {
  const lines = new Map<string, TellingLine>();
  const unproven: number[] = [];
  for (const [slot, { kind, observation }] of lenses.entries()) {
    if (kind === null || observation === null) {
      continue;
    }
    const found = tellingLine(
      { account, multiplier },
      lenses,
      lenses.map((lens, i) =>
        i === slot ? { ...lens, observation: null } : lens
      ),
      linesOf(kind, observation)[0]!,
      [{ kind, observation }]
    );
    if (found === null) {
      unproven.push(slot);
    } else {
      lines.set(`${found.line} ${found.observation}`, found);
    }
  }
  return { lines: [...lines.values()], unproven };
};

/** Whether the account has the Lenses of a layout and room for them. */
const canLie = (
  account: ResearchAccount,
  lenses: readonly Lens[],
  layout: readonly PlacedLens[]
): boolean => {
  const kinds = (list: readonly PlacedLens[]) =>
    list
      .map(({ kind }) => String(kind))
      .sort()
      .join();
  const open = openObservations(account);
  const on = new Map<number, number>();
  for (const { observation } of layout) {
    if (observation !== null) {
      on.set(observation, (on.get(observation) ?? 0) + 1);
    }
  }
  return (
    kinds(lenses) === kinds(layout) &&
    [...on].every(
      ([o, count]) =>
        count <= lensesPerObservation(account.level) &&
        o < open &&
        account.observations[o]?.found &&
        account.level >= (OBSERVATIONS[o]?.level ?? Infinity)
    )
  );
};

export const planLensJob = ({
  account: given,
  lenses,
  multiplier,
  layout,
  onlyLoose = false,
}: LensJobRequest): LensJob => {
  // The Research screen is open, so its totals are counted anew.
  const { counted: _, ...rest } = given;
  const account: ResearchAccount = { ...rest, lenses };
  if (onlyLoose) {
    // One that no Script can move takes no place from another.
    const isIn = lenses.map((lens) => !isOutOfReach(lens));
    const inReach = {
      ...account,
      lenses: lenses.filter((_lens, slot) => isIn[slot]),
    };
    const places = withLoosePlaced(inReach, (list) => {
      const of = { ...account, lenses: list };
      const insight = insightPerHour(of).value;
      return (
        lensSum(of).value +
        // Settles it only where the Research EXP is the same.
        insight.reduce((sum, one) => sum + one, 0) * 1e-6
      );
    });
    const placed = lenses.map(({ kind }, slot): PlacedLens =>
      isIn[slot] ? places.shift()! : { kind, observation: null }
    );
    return jobTo(placed, { account, lenses, multiplier });
  }
  if (layout !== null) {
    if (!canLie(account, lenses, layout)) {
      throw new Error("the planned Lenses do not fit the account");
    }
    return jobTo(layout, { account, lenses, multiplier });
  }
  const best = planWeekLenses({
    account,
    multiplier: PLAN_MULTIPLIER,
  });
  return jobTo(best.lenses, { account, lenses, multiplier });
};

/** The job of one layout, whatever it earns; `account` holds the Lenses. */
export const jobTo = (
  layout: readonly PlacedLens[],
  {
    account,
    lenses,
    multiplier,
  }: Pick<LensJobRequest, "account" | "lenses" | "multiplier">
): LensJob => {
  let now = [...lenses];
  const steps = lensSteps(
    lenses,
    layout,
    lensesPerObservation(account.level)
  ).map((step): CheckedStep => {
    const checked = checkedStep({ account, multiplier }, [now], step);
    now = played(now, step);
    return checked;
  });
  // A Lens beside the Lens panel stays where it is, and the others are placed.
  const outOfReach = lenses.flatMap((_, slot) =>
    isOutOfReach(lenses[slot]!) ? [slot] : []
  );
  return {
    outOfReach,
    layout: layout.map(({ kind, observation }) => ({ kind, observation })),
    steps,
    rateNow: multiplier === null ? null : totalRate(account, multiplier),
    rateAfter:
      multiplier === null
        ? null
        : totalRate({ ...account, lenses: now }, multiplier),
  };
};
