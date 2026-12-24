// What the Script has seen in the game and the Save may not show yet, kept
// across Runs (#408): the rolls left, the Observations found, and the
// sparkles that did not come into view.

import type { TripMemory } from "../../../../shared/research/trip";
import { newestCount } from "../../../../shared/save-lag";
import type { ResearchTripState } from "../../../../types/scripts";

const DAY_MS = 24 * 60 * 60_000;

/** The rolls left by the Save, and when it was received. */
export type SavedRolls = {
  left: number | null;
  receivedAt: number;
};

/** A roll with the count before it, and when it was sent. */
export type OpenRoll = { observation: number; before: number; sentAt: number };

/** When the day's rolls are set anew, by our clock; a day from now when the
 *  Save does not say. Counted from when the Save was built: the game's own clock
 *  can be far behind ours, and a cached Save is received again hours later
 *  (93 minutes and 4 hours, seen live). */
export const nextReset = (
  builtAt: number,
  secondsToReset: number | null,
  now: number
): number => {
  if (secondsToReset === null) {
    return now + DAY_MS;
  }
  const at = builtAt + secondsToReset * 1000;
  return at > now ? at : at + Math.ceil((now - at) / DAY_MS) * DAY_MS;
};

export const createTripMemory = (
  publish: (state: ResearchTripState) => void = () => {}
) => {
  let state: ResearchTripState = { rolls: null, notSeen: [], found: [] };
  let open: OpenRoll | null = null;
  let character: number | null = null;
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
    /** Whose trips these are: another active character starts anew. A roll with
     *  no answer yet stays open. */
    belongsTo: (active: number): void => {
      if (character !== null && character !== active) {
        set({ rolls: null, notSeen: [], found: [] });
      }
      character = active;
    },
    /** After a Game restart (#457): rolls and finds may be lost. */
    forgetGame: (): void => {
      open = null;
      set({ rolls: null, notSeen: [], found: [] });
    },
    /** The rolls left: the screen's count until a Save can know better. */
    rollsLeft: (saved: SavedRolls, now: number): number | null => {
      return newestCount(at(now).rolls, {
        left: saved.left,
        at: saved.receivedAt,
      });
    },
    /** A roll was sent and its answer is not known yet: no other may follow
     *  before it is, not even in a later Run. */
    openRoll: (): OpenRoll | null => open,
    rollSent: (roll: OpenRoll): void => {
      open = roll;
    },
    rollAnswered: (): void => {
      open = null;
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
