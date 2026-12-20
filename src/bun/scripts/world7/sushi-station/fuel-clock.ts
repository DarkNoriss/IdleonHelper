// The fuel Auto counts through a Cycle (#257). Counted from the Cycle's start
// alone, with only the Fill hold's waits credited, it missed the time each
// Cook's click and read, the Bursts and the park took: the count trailed the
// fuel on screen more every Cycle, and the Cooks came slower than the fuel.
// The clock counts the generation over all the time since its anchor.

const HOUR_MS = 3_600_000;

export type FuelClock = {
  /**
   * The fuel at time `t`: the last look's plus the generation since, at most
   * the cap. Each look takes the generation `gen()` gives now for the time
   * after it: a Board that changed (its Charcoal) counts from the look that
   * saw it, never back over the time before.
   */
  at(t: number): number;
  /** Sets the fuel at `t` (a Cook's cost taken), between 0 and the cap. */
  set(fuel: number, t: number): void;
  /** How long from `t` until the fuel is `amount`: 0 when it is there, Infinity when it never comes. */
  msUntil(amount: number, t: number): number;
};

const clamp = (fuel: number, cap: number): number =>
  Math.max(0, Math.min(cap, fuel));

/**
 * A clock from `start`, at the generation per hour `gen()` gives (the Board
 * as read), stopping at `cap`.
 */
export const createFuelClock = (
  start: { fuel: number; at: number },
  gen: () => number,
  cap: number
): FuelClock => {
  let anchor = { fuel: clamp(start.fuel, cap), at: start.at, gen: gen() };
  const at = (t: number): number => {
    if (t <= anchor.at) {
      // No time to count, but the Board may have changed (#293): its
      // generation counts from the anchor on.
      anchor = { ...anchor, gen: gen() };
      return anchor.fuel;
    }
    const fuel = Math.min(
      cap,
      anchor.fuel + (anchor.gen * (t - anchor.at)) / HOUR_MS
    );
    anchor = { fuel, at: t, gen: gen() };
    return fuel;
  };
  return {
    at,
    set: (fuel, t) => {
      anchor = { fuel: clamp(fuel, cap), at: t, gen: gen() };
    },
    msUntil: (amount, t) => {
      const now = at(t);
      if (now >= amount) {
        return 0;
      }
      return amount > cap || anchor.gen <= 0
        ? Infinity
        : Math.ceil(((amount - now) / anchor.gen) * HOUR_MS);
    },
  };
};
