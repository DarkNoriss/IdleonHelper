// The numbers of the Swap pace test (`swap-pace.ts`): what each way of sending
// Swaps lost and took, and what a whole sort would take at those rates.

/** The Swaps of the sort the projection is for. */
export const SORT_SWAPS = 36;

/** One pass: a Swap on each pair, in the same order. */
export type Pass = {
  readonly swaps: number;
  /** Which Swaps did not land on their first send, by place in the pass from 0. */
  readonly lost: readonly number[];
  /** From before the first drag to after the last, with what the mode waits
   *  for and sends again in between. */
  readonly sendMs: number;
  /** The whole-Board read after it; null where the reads are in `sendMs`. */
  readonly readMs: number | null;
};

export type ModeTotals = {
  readonly mode: string;
  readonly swaps: number;
  readonly lost: number;
  readonly streaks: readonly number[];
  readonly msPerSwap: number;
  readonly readMs: number | null;
  readonly projectedMs: number;
};

/** The lengths of the runs of lost Swaps next to each other. */
export const streaksOf = (lost: readonly number[]): number[] => {
  const streaks: number[] = [];
  lost.forEach((at, i) => {
    if (i > 0 && lost[i - 1] === at - 1) {
      streaks[streaks.length - 1]!++;
    } else {
      streaks.push(1);
    }
  });
  return streaks;
};

/**
 * How many rounds it takes until every one of `swaps` has landed, on average,
 * when each round sends the lost ones again: the sum over k from 0 of
 * 1 - (1 - loss^k)^swaps.
 */
export const roundsFor = (swaps: number, loss: number): number => {
  if (loss >= 1) {
    return Infinity;
  }
  let rounds = 0;
  for (let k = 0; k < 10_000; k++) {
    const goesOn = 1 - (1 - loss ** k) ** swaps;
    if (goesOn < 1e-9) {
      break;
    }
    rounds += goesOn;
  }
  return rounds;
};

/** What `projectedMs` is, for the log. */
export const PROJECTION_TEXT = `projected sort of ${SORT_SWAPS} Swaps = ${SORT_SWAPS} x s / (1 - p) + rounds x r, with s the send time a Swap, p the loss, r the mean read after a pass, and rounds = the sum over k >= 0 of 1 - (1 - p^k)^${SORT_SWAPS}; for "read each" and the sort it is ${SORT_SWAPS} x s, as their reads and resends are in s (the sort's one read is there for each 12 Swaps, so its projection is too long). It takes each loss as independent and the redo as the same Swaps sent the same way: a real sort's Swaps share Slots, so a lost one can change what comes after it`;

export const totalsOf = (mode: string, passes: readonly Pass[]): ModeTotals => {
  const sum = (of: (pass: Pass) => number): number =>
    passes.reduce((all, pass) => all + of(pass), 0);
  const swaps = sum((p) => p.swaps);
  const lost = sum((p) => p.lost.length);
  const msPerSwap = sum((p) => p.sendMs) / swaps;
  const reads = passes.flatMap((p) => (p.readMs === null ? [] : [p.readMs]));
  const readMs =
    reads.length === 0 ? null : reads.reduce((a, b) => a + b, 0) / reads.length;
  const loss = lost / swaps;
  return {
    mode,
    swaps,
    lost,
    streaks: passes.flatMap((p) => streaksOf(p.lost)),
    msPerSwap,
    readMs,
    projectedMs:
      readMs === null
        ? SORT_SWAPS * msPerSwap
        : loss >= 1
          ? Infinity
          : (SORT_SWAPS * msPerSwap) / (1 - loss) +
            roundsFor(SORT_SWAPS, loss) * readMs,
  };
};

/** Streak lengths, how often each: "1 x3, 2 x1", or "none". */
export const streakText = (streaks: readonly number[]): string => {
  const counts = new Map<number, number>();
  for (const length of streaks) {
    counts.set(length, (counts.get(length) ?? 0) + 1);
  }
  return counts.size === 0
    ? "none"
    : [...counts]
        .sort(([a], [b]) => a - b)
        .map(([length, times]) => `${length} x${times}`)
        .join(", ");
};

export const inSeconds = (ms: number, digits = 2): string =>
  Number.isFinite(ms) ? `${(ms / 1000).toFixed(digits)} s` : "never";

/** One row of the final table. */
export const totalsLine = (t: ModeTotals): string =>
  [
    t.mode,
    `${t.swaps} Swaps`,
    `${t.lost} lost`,
    `${((100 * t.lost) / t.swaps).toFixed(1)} %`,
    `streaks ${streakText(t.streaks)}`,
    `${inSeconds(t.msPerSwap, 3)} a Swap`,
    t.readMs === null
      ? "reads included"
      : `${inSeconds(t.readMs)} a final read`,
    `sort of ${SORT_SWAPS}: ${inSeconds(t.projectedMs, 1)}`,
  ].join(" | ");
