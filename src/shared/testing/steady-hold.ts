const shown = (ms: number): string => `${Number(ms.toFixed(1))} ms`;

/** How many times a hold is measured before it counts as the thread's own. */
export const HOLD_TRIES = 3;

/** The longest gap between ticks of a `tickMs` timer while `work` runs: how
 *  long the thread was held, the wait after the last tick counted. */
export const longestHold = async (
  work: () => Promise<unknown>,
  tickMs = 5
): Promise<number> => {
  let last = performance.now();
  let longest = 0;
  const tick = setInterval(() => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
  }, tickMs);
  try {
    await work();
    return Math.max(longest, performance.now() - last);
  } finally {
    clearInterval(tick);
  }
};

/**
 * A hold measured up to `tries` times (#663, ADR 0043): the first measure
 * under the bound, or the shortest when none is. One tick the machine delivers
 * late fails a single measure of a thread that did no work; work the thread
 * does on every request is there in every measure. A hold that comes on the
 * first use only, or now and then, passes on a later try: read the printed
 * tries for it. Every try is printed, green or red. The hold itself, for the
 * test's `expect`.
 */
export const steadyHold = async (
  what: string,
  boundMs: number,
  measure: () => Promise<number>,
  tries = HOLD_TRIES
): Promise<number> => {
  let shortest = Infinity;
  for (let attempt = 1; attempt <= tries; attempt++) {
    const hold = await measure();
    console.log(
      `${what}, try ${attempt} of ${tries}: ${shown(hold)} of ${shown(boundMs)}`
    );
    shortest = Math.min(shortest, hold);
    if (hold < boundMs) return hold;
  }
  return shortest;
};
