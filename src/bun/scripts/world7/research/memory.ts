// What the Script has seen in the game and the Save may not show yet, kept
// across Runs (#408): the rolls left, the Observations found, and the
// sparkles that did not come into view.

import type { TripMemory } from "../../../../shared/research/trip";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import type { ResearchTripState } from "../../../../types/scripts";

const DAY_MS = 24 * 60 * 60_000;

/** The rolls left by the Save, when it was received, and its next reset. */
export type SavedRolls = {
  left: number | null;
  receivedAt: number;
  resetAt: number;
};

/** When the day's rolls are set anew, by a Save's clock; a day from now when
 *  the Save does not say. The game's clock may run slower than ours, so the
 *  real reset can come later. */
export const nextReset = (
  gameClock: number | null,
  secondsToReset: number | null,
  now: number
): number => {
  if (gameClock === null || secondsToReset === null) {
    return now + DAY_MS;
  }
  const at = (gameClock + secondsToReset) * 1000;
  return at > now ? at : at + Math.ceil((now - at) / DAY_MS) * DAY_MS;
};

export const createTripMemory = (
  publish: (state: ResearchTripState) => void = () => {}
) => {
  let state: ResearchTripState = { rolls: null, notSeen: [], found: [] };
  const set = (next: ResearchTripState): void => {
    state = next;
    publish(next);
  };
  const at = (now: number): ResearchTripState => ({
    ...state,
    rolls: state.rolls !== null && state.rolls.until > now ? state.rolls : null,
    notSeen: state.notSeen.filter(({ until }) => until > now),
  });

  return {
    /** The rolls left: the screen's count until a Save can know better. */
    rollsLeft: (saved: SavedRolls, now: number): number | null => {
      const { rolls } = at(now);
      const isSaveOlder =
        rolls !== null &&
        (saved.receivedAt <= rolls.seenAt ||
          now < rolls.seenAt + CLOUD_WRITE_INTERVAL_MS);
      return isSaveOlder ? rolls.left : saved.left;
    },
    trip: (now: number): TripMemory => ({
      notSeen: at(now).notSeen.map(({ observation }) => observation),
      found: state.found,
    }),
    sawRolls: (left: number, now: number, resetAt: number): void =>
      set({ ...at(now), rolls: { left, seenAt: now, until: resetAt } }),
    foundOne: (observation: number, now: number): void =>
      set({
        ...at(now),
        found: [...new Set([...state.found, observation])],
      }),
    didNotSee: (observation: number, now: number, resetAt: number): void =>
      set({
        ...at(now),
        notSeen: [
          ...at(now).notSeen.filter((one) => one.observation !== observation),
          { observation, until: resetAt },
        ],
      }),
  };
};

export type ResearchTripMemory = ReturnType<typeof createTripMemory>;
