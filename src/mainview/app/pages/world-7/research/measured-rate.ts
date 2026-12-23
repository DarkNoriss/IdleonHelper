// The EXP per hour that two Saves of one layout show (ADR 0051), from the
// Saves the page gets while the app runs.
import {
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
  const rate = gap > LONGEST_GAP ? null : multiplierFromSaves(anchor, saved);
  if (rate === null || !rate.ok) {
    return {
      anchor: saved,
      newest: saved,
      measured,
      changedSince: measured !== null,
    };
  }
  return {
    anchor,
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
