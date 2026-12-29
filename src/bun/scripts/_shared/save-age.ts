// How old the game data of a Save is, for a Script that remembers what it did
// in the game until a Save can show it.

import type { SaveSnapshot } from "../../save/save-holder";

export { SAVE_TRAVEL_MS } from "../../../shared/save-lag";

/**
 * Until when a Save can show what was done in the game: when it was first
 * built, not received, since an old one can be received again hours later
 * (#408). The app also builds one again from the same game data, for a
 * companion update for one, and that shows nothing new. 0 for one that
 * came as kept, whose age is not known: also once the server confirms the same
 * game data, as at an app start, and until there is other data.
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

/** When a Save came to the app: the same game data can come again hours later
 *  (#408), and the times of a Save count from when it was new. */
export const receivedAtOf = (
  { lastUpdated, receivedAt }: SaveSnapshot,
  builtAt: number
): number => (builtAt > 0 ? builtAt : (lastUpdated ?? receivedAt));
