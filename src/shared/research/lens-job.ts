/**
 * What the `lenses` mode asks its planning worker (#411, ADR 0014): the
 * layout, the drags to it, and what the Research screen should say after each.
 */
import type { Lens, LensKind } from "@/types/research";
import { type LensStep, lensSteps, played } from "./lens-moves";
import { planLenses, withLoosePlaced } from "./lens-plan";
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
  /** With this Lens on its target: whether an alike Lens still lies where it
   *  came from (`after`) or came in its place (`gone`). null when no line can
   *  tell, or none is there. */
  twin: LineCheck | null;
};

export type LensJobRequest = {
  account: ResearchAccount;
  /** The account's Lenses by slot, where they are now. */
  lenses: Lens[];
  /** The rate on screen divided by the Lenses' sum; null when it is not
   *  known, and then no line is predicted. */
  multiplier: number | null;
  /** What an earlier Run left undone; null for a new plan. */
  layout: PlacedLens[] | null;
  /** Whether that layout is played whatever it earns: Research Auto's own. */
  given?: boolean;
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
};

/** Whether a number on screen is the predicted one: within 0.01% and half of
 *  the last digit it shows. */
export const agrees = (read: number, predicted: number): boolean =>
  Math.abs(read - predicted) <= slackOf(predicted);

const slackOf = (predicted: number): number => Math.abs(predicted) * 1e-4 + 0.5;

type Line = Pick<LineCheck, "line" | "observation">;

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

const checksOf = (
  account: ResearchAccount,
  multiplier: number | null,
  now: readonly Lens[],
  after: readonly Lens[],
  step: LensStep
): Pick<CheckedStep, "arrives" | "leaves" | "twin"> => {
  if (multiplier === null) {
    return { arrives: null, leaves: null, twin: null };
  }
  const without = (lenses: readonly Lens[], gone: number): Lens[] =>
    lenses.map((lens, slot) =>
      slot === gone ? { ...lens, observation: null } : lens
    );
  const nowhere = without(now, step.slot);
  const twin = now.findIndex(
    ({ kind, observation }, slot) =>
      slot !== step.slot && kind === step.kind && observation === step.from
  );
  const isShown = ({ observation }: Line): boolean =>
    observation === null ||
    (observation < openObservations(account) &&
      Boolean(account.observations[observation]?.found));
  const first = (
    observation: number | null,
    isTold: (check: LineCheck) => boolean,
    away: readonly Lens[] = nowhere
  ): LineCheck | null => {
    const lines = observation === null ? [] : linesOf(step.kind, observation);
    for (const line of lines.filter(isShown)) {
      const value = (lenses: readonly Lens[]) =>
        lineValue({ ...account, lenses }, multiplier, line);
      const check = {
        ...line,
        before: value(now),
        after: value(after),
        gone: value(away),
      };
      if (Math.max(check.before, check.after) < MOST_DIGITS && isTold(check)) {
        return check;
      }
    }
    return null;
  };
  return {
    // The line must also tell the target from no Observation, or a lost drop
    // passes for one that arrived.
    arrives: first(
      step.to ?? step.from,
      ({ before, after: then, gone }) =>
        canTell(before, then) && (step.to === null || canTell(then, gone))
    ),
    leaves: first(step.from, ({ before, gone }) => canTell(before, gone)),
    twin:
      twin < 0
        ? null
        : first(
            step.from,
            ({ after: then, gone }) => canTell(then, gone),
            without(after, twin)
          ),
  };
};

const isStillGood = (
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
  layout: leftOver,
  given: isGiven = false,
  onlyLoose = false,
}: LensJobRequest): LensJob => {
  // The Research screen is open, so its totals are counted anew.
  const { counted: _, ...rest } = given;
  const account: ResearchAccount = { ...rest, lenses };
  if (onlyLoose) {
    const layout = withLoosePlaced(account, (list) => {
      const placed = { ...account, lenses: list };
      const insight = insightPerHour(placed).value;
      return (
        lensSum(placed).value +
        // Settles it only where the Research EXP is the same.
        insight.reduce((sum, one) => sum + one, 0) * 1e-6
      );
    });
    return jobTo(layout, { account, lenses, multiplier });
  }
  if (isGiven && leftOver !== null) {
    if (!isStillGood(account, lenses, leftOver)) {
      throw new Error("the planned Lenses do not fit the account");
    }
    return jobTo(leftOver, { account, lenses, multiplier });
  }
  // Only the Lenses move, so the whole multiplier is outside the plan: it
  // scales every layout alike.
  const fresh = planLenses({
    account,
    multiplier: { otherAdditive: 0, otherFactors: 1 },
  }).once.lenses;
  const sumOf = (list: readonly PlacedLens[]): number =>
    lensSum({ ...account, lenses: list }).value;
  // An earlier Run's layout is finished unless something better is open since:
  // a find, a level, or Lenses the player moved.
  const layout =
    leftOver !== null &&
    isStillGood(account, lenses, leftOver) &&
    sumOf(leftOver) >= sumOf(fresh) * (1 - 1e-9)
      ? leftOver
      : fresh;
  return jobTo(layout, { account, lenses, multiplier });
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
    const after = played(now, step);
    const checks = checksOf(account, multiplier, now, after, step);
    now = after;
    return { ...step, ...checks };
  });
  return {
    layout: layout.map(({ kind, observation }) => ({ kind, observation })),
    steps,
    rateNow: multiplier === null ? null : totalRate(account, multiplier),
    rateAfter:
      multiplier === null
        ? null
        : totalRate({ ...account, lenses: now }, multiplier),
  };
};
