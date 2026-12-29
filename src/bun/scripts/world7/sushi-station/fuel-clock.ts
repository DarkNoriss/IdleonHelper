// The fuel the Cook Script counts through a Cycle (#257). Counted from the Cycle's start
// alone, with only the Fill hold's waits credited, it missed the time each
// Cook's click and read, the Bursts and the park took: the count trailed the
// fuel on screen more every Cycle, and the Cooks came slower than the fuel.
// The clock counts the generation over all the time since its anchor.
//
// The game's generation trails the Save formulas' while the Cook Script works the
// window (#293: about 1 % in a fill, likely the frames a capture stalls past
// the game's 200 ms clamp). Carried from Cook to Cook, that drift passed any
// fixed margin in a long fill. So the clock runs at a pace, the share of the
// formulas' generation the game gives, learned from what a Cook that shows
// no sushi proves: the fuel was under its cost at the click.

const HOUR_MS = 3_600_000;

export type FuelClock = {
  /**
   * The fuel at time `t`: the last look's plus the generation since at the
   * pace, at most the cap. Each look takes the generation `gen()` gives now
   * for the time after it: a Board that changed (its Charcoal) counts from
   * the look that saw it, never back over the time before.
   */
  at(t: number): number;
  /** Sets the fuel at `t` (a Cook's cost taken), between 0 and the cap. */
  set(fuel: number, t: number): void;
  /** How long from `t` until the fuel is `amount`: 0 when it is there, Infinity when it never comes. */
  msUntil(amount: number, t: number): number;
  /** The share of `gen()` the clock counts; 1 until a miss teaches it (#293). */
  pace(): number;
  /** Counts the generation from `t` on at `pace` (the time before at the old one). */
  setPace(pace: number, t: number): void;
  /**
   * All the generation counted so far, before the pace and after the cap: a
   * running total, so a span is the difference of two reads.
   */
  generated(): number;
  /** `generated()` when the fuel last stood at the cap; -Infinity before. */
  cappedAt(): number;
};

const clamp = (fuel: number, cap: number): number =>
  Math.max(0, Math.min(cap, fuel));

/**
 * A clock from `start`, at the generation per hour `gen()` gives (the Board
 * as read) times `pace`, stopping at `cap`.
 */
export const createFuelClock = (
  start: { fuel: number; at: number },
  gen: () => number,
  cap: number,
  startPace = 1
): FuelClock => {
  let pace = startPace;
  let anchor = { fuel: clamp(start.fuel, cap), at: start.at, gen: gen() };
  let generated = 0;
  let cappedAt = anchor.fuel >= cap ? 0 : -Infinity;
  /**
   * `generated` at the last few counts: a set back in time (a Cook's cost at
   * its click, after the Board read that followed it) takes back what was
   * counted after it, so each second counts once (ADR 0046).
   */
  const marks: { at: number; generated: number }[] = [
    { at: anchor.at, generated },
  ];
  const mark = (t: number): void => {
    marks.push({ at: t, generated });
    if (marks.length > 16) {
      marks.shift();
    }
  };
  const at = (t: number): number => {
    if (t <= anchor.at) {
      // No time to count, but the Board may have changed (#293): its
      // generation counts from the anchor on.
      if (t === anchor.at) {
        mark(t);
      }
      anchor = { ...anchor, gen: gen() };
      return anchor.fuel;
    }
    const fuel = Math.min(
      cap,
      anchor.fuel + (pace * anchor.gen * (t - anchor.at)) / HOUR_MS
    );
    if (pace > 0) {
      generated += (fuel - anchor.fuel) / pace;
    }
    if (fuel >= cap) {
      cappedAt = generated;
    }
    anchor = { fuel, at: t, gen: gen() };
    mark(t);
    return fuel;
  };
  return {
    at,
    set: (fuel, t) => {
      if (t < anchor.at) {
        const before = marks.findLast((m) => m.at <= t);
        if (before !== undefined) {
          generated = before.generated;
          cappedAt = Math.min(cappedAt, generated);
        }
        while (marks.length > 0 && marks[marks.length - 1]!.at > t) {
          marks.pop();
        }
      }
      anchor = { fuel: clamp(fuel, cap), at: t, gen: gen() };
      if (anchor.fuel >= cap) {
        cappedAt = generated;
      }
    },
    msUntil: (amount, t) => {
      const now = at(t);
      if (now >= amount) {
        return 0;
      }
      const perHour = anchor.gen * pace;
      return amount > cap || perHour <= 0
        ? Infinity
        : Math.ceil(((amount - now) / perHour) * HOUR_MS);
    },
    pace: () => pace,
    setPace: (next, t) => {
      at(t);
      pace = next;
    },
    generated: () => generated,
    cappedAt: () => cappedAt,
  };
};

/** The pace a miss may teach: outside it, the miss is not the drift (#293: it measured 1-3 %). */
export const PACE_RANGE = { min: 0.95, max: 1.05 } as const;
/** A miss teaches the pace only after this many Cooks' generation: a shorter span is the anchor's error, not the pace's. */
export const PACE_MIN_COOKS = 10;

/**
 * The pace a Cook that showed no sushi proves (#293). The fuel on screen was
 * under `cost` at the click, though the clock counted `counted` there, after
 * `generated` of generation (before the pace) since an anchor the screen
 * agreed with. The clock and the game differ only in the pace over that
 * span, so the game's pace is at most `pace - (counted - cost) / generated`:
 * the miss comes at the first Cook the drift reaches, so it is about that.
 * Null when the span is too short or the result is outside `PACE_RANGE`.
 */
export const paceAfterMiss = (miss: {
  pace: number;
  counted: number;
  cost: number;
  generated: number;
}): number | null => {
  if (!(miss.cost > 0) || !(miss.generated >= PACE_MIN_COOKS * miss.cost)) {
    return null;
  }
  const pace = miss.pace - (miss.counted - miss.cost) / miss.generated;
  return pace >= PACE_RANGE.min && pace <= PACE_RANGE.max ? pace : null;
};

/**
 * The share of the generation since the last Cook that showed sushi a miss
 * keeps as fuel (#293). That Cook proved the fuel at least its cost, so at
 * least 0 after it, and the generation since came at about the pace: the
 * fuel at the miss is at least this share of it, and under a Cook's cost.
 */
export const MISS_FLOOR_SHARE = 0.95;

/**
 * The fuel a miss proves at least: `MISS_FLOOR_SHARE` of the generation
 * counted since the last Cook that showed sushi (`sinceCook`, at the pace;
 * null when none this Cycle, so 0), and less than `cost`.
 */
export const fuelFloorAtMiss = (
  sinceCook: number | null,
  cost: number
): number =>
  sinceCook === null
    ? 0
    : Math.max(
        0,
        Math.min(MISS_FLOOR_SHARE * cost, MISS_FLOOR_SHARE * sinceCook)
      );
