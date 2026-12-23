// The EXP per hour that two Saves of one layout show (ADR 0051), from the
// Saves the page gets while the app runs.
import {
  insightPerHour,
  lensSum,
  multiplierFromSaves,
  type SavedAccount,
} from "@/shared/research/rules";

export type MeasuredRate = {
  /** Research EXP per hour with the layout it was measured on. */
  perHour: number;
  /** The Research multiplier. */
  multiplier: number;
  /** The game's clock at the later Save, ms. */
  at: number;
  /** Paid time between the two Saves. */
  seconds: number;
};

export type RateWatch = {
  /** The first Save the newest one is measured against. */
  anchor: SavedAccount | null;
  newest: SavedAccount | null;
  measured: MeasuredRate | null;
  /** The newest Save has another layout, level or Insight than `measured`. */
  changedSince: boolean;
};

export const NO_RATE: RateWatch = {
  anchor: null,
  newest: null,
  measured: null,
  changedSince: false,
};

/** Seconds of the game's clock between two Saves of a game that stayed open.
 *  It writes one every few minutes, and a closed game earns nothing while its
 *  clock goes on. */
const LONGEST_GAP = 15 * 60;

/** One layout earns one rate, but EXP is paid in steps, so two short times
 *  may differ by this share. More apart, and some time was not paid. */
const SAME_RATE = 0.1;

/** Whether the Insight EXP gained shows that the clock ran on unpaid. A bonus
 *  counted as 0 only makes the time it allows longer. */
const clockRanOn = (before: SavedAccount, after: SavedAccount): boolean => {
  const { value: rates } = insightPerHour(before.account);
  const rate = rates.reduce((total, one) => total + one, 0);
  if (rate <= 0) {
    return false;
  }
  const gained = rates.reduce(
    (total, one, o) =>
      one > 0
        ? total +
          (after.account.observations[o]?.insightExp ?? 0) -
          (before.account.observations[o]?.insightExp ?? 0)
        : total,
    0
  );
  const seconds = (after.clock ?? 0) - (before.clock ?? 0);
  return seconds > (gained / rate) * 3600 * (1 + SAME_RATE);
};

/** The multiplier two Saves give, or null when they do not fit. */
const between = (before: SavedAccount, after: SavedAccount) => {
  const rate = multiplierFromSaves(before, after);
  return rate.ok && !clockRanOn(before, after) ? rate : null;
};

/** What is known of the rate once `saved` has come. */
export const watchRate = (watch: RateWatch, saved: SavedAccount): RateWatch => {
  const { anchor, newest, measured } = watch;
  if (anchor === null || newest === null) {
    return { ...NO_RATE, anchor: saved, newest: saved };
  }
  const gap = (saved.clock ?? 0) - (newest.clock ?? 0);
  if (gap === 0 && saved.clock !== null) {
    return watch;
  }
  // An older Save, another character or a lost level: nothing measured
  // before is known to hold for it.
  if (
    saved.clock === null ||
    gap < 0 ||
    saved.character !== newest.character ||
    saved.account.level < newest.account.level
  ) {
    return { ...NO_RATE, anchor: saved, newest: saved };
  }
  const latest = gap > LONGEST_GAP ? null : between(newest, saved);
  if (latest === null) {
    return {
      anchor: saved,
      newest: saved,
      measured,
      changedSince: measured !== null,
    };
  }
  // Measured since the anchor when the latest time agrees. A lower rate means
  // that some of the latest time was not paid, or that a bonus ended: the next
  // Save tells. A higher one, that the time before was not paid in full.
  const whole = between(anchor, saved);
  const known = measured !== null && whole !== null && anchor !== newest;
  if (known && latest.multiplier < measured.multiplier * (1 - SAME_RATE)) {
    return { ...watch, anchor: saved, newest: saved };
  }
  const agrees =
    whole !== null && latest.multiplier <= whole.multiplier * (1 + SAME_RATE);
  const rate = agrees ? whole : latest;
  return {
    anchor: agrees ? anchor : newest,
    newest: saved,
    measured: {
      perHour: rate.multiplier * lensSum(saved.account).value,
      multiplier: rate.multiplier,
      at: saved.clock * 1000,
      seconds: rate.paidSeconds,
    },
    changedSince: false,
  };
};
