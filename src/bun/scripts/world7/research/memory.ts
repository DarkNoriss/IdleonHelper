// What the Observation trips have seen in the game and the Save may not show yet
// (#408): the rolls left, the Observations found, and the sparkles that did not
// come into view. The page and the alerts have all of it. A Run goes by what it
// saw itself; of an earlier one it knows when the last roll was sent, a roll
// with no answer yet (#790), and what to try last.

import type { TripMemory } from "../../../../shared/research/trip";
import { newestCount } from "../../../../shared/save-lag";
import type { ResearchTripState } from "../../../../types/scripts";
import { SAVE_TRAVEL_MS } from "../../_shared/save-age";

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
  const NOTHING: ResearchTripState = {
    rolls: null,
    notSeen: [],
    found: [],
  };
  /** Of every trip, and of this Run's. */
  let [all, own] = [NOTHING, NOTHING];
  let lastRollAt: number | null = null;
  let open: OpenRoll | null = null;
  let character: number | null = null;
  /** Since this Run began: what it still sees is of the old account. */
  let isSignedOut = false;
  const at = (state: ResearchTripState, now: number): ResearchTripState => ({
    ...state,
    rolls: state.rolls !== null && state.rolls.until > now ? state.rolls : null,
    notSeen: state.notSeen.filter(({ until }) => until > now),
  });
  const saw = (
    now: number,
    change: (state: ResearchTripState) => Partial<ResearchTripState>
  ): void => {
    const next = (state: ResearchTripState): ResearchTripState => ({
      ...at(state, now),
      ...change(at(state, now)),
    });
    own = next(own);
    if (!isSignedOut) {
      all = next(all);
      publish(all);
    }
  };
  const forget = (): void => {
    open = null;
    lastRollAt = null;
    all = NOTHING;
    publish(all);
  };

  return {
    /** A Run begins: what an earlier one saw is for a newer Save to say. */
    newRun: (): void => {
      own = NOTHING;
      isSignedOut = false;
    },
    /** Whether a Save built at `builtAt` shows every roll that was sent. */
    isSure: (builtAt: number): boolean =>
      lastRollAt === null || builtAt > lastRollAt + SAVE_TRAVEL_MS,
    /** When the last roll was sent; 0 for none. */
    sentAt: (): number => lastRollAt ?? 0,
    /** The first time a Save can show the last roll. */
    shownFrom: (): number =>
      lastRollAt === null ? 0 : lastRollAt + SAVE_TRAVEL_MS,
    /** Who makes the trips from now on. Only what one could not see is its own:
     *  the rolls and the finds are the account's. */
    belongsTo: (active: number): void => {
      character = active;
    },
    /** After a Game restart (#457): rolls and finds may be lost. */
    forgetGame: (): void => {
      own = NOTHING;
      forget();
    },
    /** The next account has its own rolls and finds. A Run that still goes on
     *  keeps what it saw for itself, and leaves nothing of it here (#803). */
    signedOut: (): void => {
      isSignedOut = true;
      forget();
    },
    /** The rolls left: the screen's count until a Save can know better. */
    rollsLeft: (saved: SavedRolls, now: number): number | null => {
      return newestCount(at(own, now).rolls, {
        left: saved.left,
        at: saved.receivedAt,
      });
    },
    /** A roll was sent and its answer is not known yet: no other may follow
     *  before it is, not even in a later Run. */
    openRoll: (): OpenRoll | null => open,
    rollSent: (roll: OpenRoll): void => {
      if (!isSignedOut) {
        open = roll;
        lastRollAt = roll.sentAt;
      }
    },
    rollAnswered: (): void => {
      open = null;
    },
    trip: (now: number): TripMemory => ({
      notSeen: at(own, now).notSeen.map(({ observation }) => observation),
      found: own.found,
    }),
    /** Those any Run of today marked for this character: a new Run tries them last, so that one
     *  that never works does not keep it from the others. */
    markedToday: (now: number): Set<number> =>
      new Set(
        at(all, now)
          .notSeen.filter((one) => one.character === character)
          .map(({ observation }) => observation)
      ),
    sawRolls: (left: number, now: number, resetAt: number): void =>
      saw(now, () => ({ rolls: { left, seenAt: now, until: resetAt } })),
    foundOne: (observation: number, now: number): void =>
      saw(now, ({ found }) => ({
        found: [...new Set([...found, observation])],
      })),
    /** A trip could not get to it, see its sparkles or roll there. */
    didNotSee: (observation: number, now: number, resetAt: number): void =>
      saw(now, ({ notSeen }) => ({
        notSeen: [
          ...notSeen.filter(
            (one) =>
              one.observation !== observation || one.character !== character
          ),
          { character, observation, until: resetAt },
        ],
      })),
  };
};

export type ResearchTripMemory = ReturnType<typeof createTripMemory>;
