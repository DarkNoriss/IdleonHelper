// The doubling wait: a Script that cannot go on ends its Run and comes back
// after a first wait, doubling to a longest one while the cause lasts. Each
// Script keeps its own state, so one never changes when the other comes back.
// Frozen Frames are the cause Scripts share, so their error is here too.

/** Ends the Run: no more input. `why` finishes "Frozen Frames: ...". */
export class FrozenFrames extends Error {
  constructor(readonly why: string) {
    super(`Frozen Frames: ${why}`);
    this.name = "FrozenFrames";
  }
}

/** Kept across Runs: the last wait while backing off, null when not. */
export type BackOffState = { waitMinutes: number | null };

/** The first wait, and the most it doubles to. */
export type BackOffLimits = {
  readonly firstMinutes: number;
  readonly maxMinutes: number;
};

export const createBackOffState = (): BackOffState => ({ waitMinutes: null });

/** Records one more Run that backs off; returns its wait in minutes. */
export const backOffWait = (
  state: BackOffState,
  { firstMinutes, maxMinutes }: BackOffLimits
): number => {
  state.waitMinutes =
    state.waitMinutes === null
      ? firstMinutes
      : Math.min(maxMinutes, state.waitMinutes * 2);
  return state.waitMinutes;
};
