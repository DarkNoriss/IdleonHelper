// What the Freeze check, the looks and the Game restart share about time.

/**
 * Longer than any stall measured (1.02 s): two Frames this far apart that are
 * the same are not of a game that runs, and no hiccup.
 */
export const MOVES_WITHIN_MS = 1100;

export const seconds = (ms: number): number => Math.round(ms / 1000);
