const shown = (ms: number): string =>
  ms < 10_000 ? `${Number(ms.toFixed(1))} ms` : `${Math.round(ms / 1000)} s`;

/** Prints a time next to its bound, so that the log of a perf run says how
 *  close it was, green or red. The time itself, for the test's `expect`. */
export const toldTime = (
  what: string,
  measuredMs: number,
  boundMs: number
): number => {
  console.log(`${what}: ${shown(measuredMs)} of ${shown(boundMs)}`);
  return measuredMs;
};
