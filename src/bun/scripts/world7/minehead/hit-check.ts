// The Hits a game shows against those worked out (ADR 0074). Each Hit shown
// says what base damage must be. Off by the same factor each time, base damage
// was wrong; off by a changing one in two Turns, the rules are.

/** Beside the rounding of a number shown. */
const TOLERANCE = 0.002;
const TURNS_OFF = 2;

/** What base damage must be, and how far off that can be, as a share of it. */
export type Implied = { baseDamage: number; error: number };

/** With the number of its Turn. */
export type TurnHit = readonly [turn: number, seen: Implied];

const agree = (a: Implied, b: Implied): boolean =>
  Math.abs(a.baseDamage / b.baseDamage - 1) <= TOLERANCE + a.error + b.error;

export type HitCheck = {
  /** Whether a Hit shown fits what base damage is taken for now. */
  fits: (seen: Implied) => boolean;
  /** Notes a Turn's Hit, in place of an earlier one of the same Turn. */
  add: (turn: number, seen: Implied) => void;
  /** What most Turns say; null before the first. */
  steady: () => Implied | null;
  /** How many Turns do not fit that. */
  off: () => number;
  areRulesWrong: () => boolean;
  /** How many Hits were compared. */
  count: () => number;
  all: () => readonly TurnHit[];
};

/** @param before - What was measured in this game so far. */
export const createHitCheck = (before: readonly TurnHit[]): HitCheck => {
  const hits = new Map(before);
  const seen = () => [...hits.values()];
  const agreeing = (with_: Implied): number =>
    seen().filter((one) => agree(one, with_)).length;
  /** Of as many the later one, the exactest of those it agrees with. */
  const steady = (): Implied | null => {
    let best: Implied | null = null;
    for (const one of seen()) {
      if (best === null || agreeing(one) >= agreeing(best)) {
        best = one;
      }
    }
    return seen()
      .filter((one) => best !== null && agree(one, best))
      .reduce<Implied | null>(
        (a, b) => (a === null || b.error < a.error ? b : a),
        null
      );
  };
  const off = (): number => {
    const now = steady();
    return now === null ? 0 : hits.size - agreeing(now);
  };
  return {
    fits: (one) => {
      const now = steady();
      return now !== null && agree(one, now);
    },
    add: (turn, one) => void hits.set(turn, one),
    steady,
    off,
    areRulesWrong: () => off() >= TURNS_OFF,
    count: () => hits.size,
    all: () => [...hits],
  };
};
