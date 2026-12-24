/** How long after a change a Save must show it before the Save wins. */
export const CLOUD_WRITE_INTERVAL_MS = 5 * 60_000;

/** What is left of something: the count seen in the game while a Save may not
 *  show it yet, else the Save's. */
export const newestCount = (
  seen: { left: number; seenAt: number } | null,
  saved: { left: number | null; at: number | null }
): number | null =>
  seen !== null &&
  (saved.at === null || saved.at < seen.seenAt + CLOUD_WRITE_INTERVAL_MS)
    ? seen.left
    : saved.left;

/** The time a Save may take from the game to the app: one that comes sooner
 *  after a change may have been written before it. */
export const SAVE_TRAVEL_MS = 10_000;
