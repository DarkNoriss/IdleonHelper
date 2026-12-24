// How old the game data of a Save is, for a Script that remembers what it did
// in the game until a Save can show it.

import type { SaveSnapshot } from "../../save/save-holder";

/** The time a Save may take from the game to the app: one that comes sooner
 *  after a change may have been written before it. */
export const SAVE_TRAVEL_MS = 10_000;

/**
 * Until when a Save can show what was done in the game: when it was first
 * built, not received, since an old one can be received again hours later
 * (#408). The app also builds one again from the same game data, for a
 * companion update for one, and that shows nothing new. 0 for one from the
 * cache, whose age is not known.
 */
export const createSaveAge = () => {
  /** The game data of the last Save looked at, and when the app first had it. */
  let had: { data: unknown; at: number } | null = null;
  return ({
    save: { data },
    lastUpdated,
    receivedAt,
    fromCache,
  }: SaveSnapshot): number => {
    // About 1 ms for a real Save.
    if (had === null || !Bun.deepEquals(had.data, data)) {
      had = { data, at: fromCache ? 0 : (lastUpdated ?? receivedAt) };
    }
    return had.at;
  };
};
