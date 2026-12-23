/**
 * The Additive part of the Research multiplier, measured from two rates on
 * screen (ADR 0051, #415): with another sum of the Grid bonuses in it, the
 * rate says how large the whole sum is.
 */
import { assumedMultiplier } from "./lens-plan";
import {
  expPerHour,
  lensSum,
  type OutsideMultiplier,
  type ResearchAccount,
} from "./rules";

/** The most the measured part may be off by the rounding of the two rates. */
const MOST_ERROR = 0.01;

/** How far the Research multiplier may move before the Additive part is
 *  measured again (#370). What the app can work out itself, as a Grid shape
 *  that moved or a new Insight level, does not count. */
export const MOST_DRIFT = 0.05;

/** A rate read on screen, with the account it was read on. */
export type RateRead = { account: ResearchAccount; perHour: number };

/** What the app works out of an account: percent points in the Additive part,
 *  and every factor beside it. */
const ownParts = (
  account: ResearchAccount
): { additive: number; factors: number } => {
  const at = (otherAdditive: number): number =>
    expPerHour(account, { otherAdditive, otherFactors: 1 }).value;
  const none = at(0);
  const factors = at(100) - none;
  return {
    factors,
    additive: factors > 0 ? (100 * none) / factors - 100 : 0,
  };
};

/** Percent points of the Additive part that differ between two accounts. */
export const additiveChange = (a: ResearchAccount, b: ResearchAccount) =>
  ownParts(b).additive - ownParts(a).additive;

/** The multiplier outside a plan, from two rates; null when they do not tell
 *  it well enough. */
export const outsideFromRates = (
  before: RateRead,
  after: RateRead
): OutsideMultiplier | null => {
  const [a, b] = [ownParts(before.account), ownParts(after.account)];
  if (
    before.perHour <= 0 ||
    after.perHour <= 0 ||
    a.factors <= 0 ||
    b.factors <= 0
  ) {
    return null;
  }
  // The share of the one whole sum in the other.
  const share =
    (before.perHour * b.factors) / (after.perHour * a.factors);
  const rounding = 0.5 / before.perHour + 0.5 / after.perHour;
  if (rounding > MOST_ERROR * Math.abs(1 - share)) {
    return null;
  }
  const otherAdditive =
    (share * b.additive - a.additive) / (1 - share) - 100;
  if (!Number.isFinite(otherAdditive) || otherAdditive < -1) {
    return null;
  }
  const one = expPerHour(after.account, { otherAdditive, otherFactors: 1 });
  return { otherAdditive, otherFactors: after.perHour / one.value };
};

/** The multiplier to plan with: with the measured Additive part while that
 *  still holds, else with a guess. `multiplier` is the whole one, null when
 *  nothing gave it. */
export const outsideOf = (
  account: ResearchAccount,
  multiplier: number | null,
  known: OutsideMultiplier | null
): { outside: OutsideMultiplier; measured: boolean } => {
  if (known !== null) {
    const lenses = lensSum(account).value;
    const predicted =
      lenses > 0 ? expPerHour(account, known).value / lenses : 0;
    const drift =
      multiplier === null || predicted <= 0 ? 1 : multiplier / predicted;
    if (Math.abs(drift - 1) <= MOST_DRIFT) {
      return {
        outside: { ...known, otherFactors: known.otherFactors * drift },
        measured: true,
      };
    }
  }
  return { outside: assumedMultiplier(account, multiplier), measured: false };
};
