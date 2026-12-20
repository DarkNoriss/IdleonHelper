// The fuel Auto counts through a Cycle (#257). Counted from the Cycle's start
// alone, with only the Fill hold's waits credited, it missed the time each
// Cook's click and read, the Bursts and the park took: the count trailed the
// fuel on screen more every Cycle, and the Cooks came slower than the fuel.
// The clock counts the generation over all the time since its anchor.

const HOUR_MS = 3_600_000;

export type FuelClock = {
  /** The fuel at time `t`: the anchor's plus the generation since, at most the cap. */
  at(t: number): number;
  /** Sets the fuel at `t` (a Cook's cost taken, a Shaker's fuel), at most the cap. */
  set(fuel: number, t: number): void;
  /** How long from `t` until the fuel is `amount`: 0 when it is there, Infinity when it never comes. */
  msUntil(amount: number, t: number): number;
};

/**
 * A clock from `start`, at the generation per hour `gen()` gives when read
 * (the Board's Fires as read then), stopping at `cap`.
 */
export const createFuelClock = (
  start: { fuel: number; at: number },
  gen: () => number,
  cap: number
): FuelClock => {
  let anchor = { fuel: Math.min(cap, start.fuel), at: start.at };
  const at = (t: number): number =>
    Math.min(cap, anchor.fuel + (gen() * Math.max(0, t - anchor.at)) / HOUR_MS);
  return {
    at,
    set: (fuel, t) => {
      anchor = { fuel: Math.min(cap, fuel), at: t };
    },
    msUntil: (amount, t) => {
      const now = at(t);
      if (now >= amount) {
        return 0;
      }
      const perHour = gen();
      return amount > cap || perHour <= 0
        ? Infinity
        : Math.ceil(((amount - now) / perHour) * HOUR_MS);
    },
  };
};
