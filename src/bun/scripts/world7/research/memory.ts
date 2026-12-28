// What the Observation trips have seen in the game and the Save may not show yet
// (#408): the rolls left, the Observations found, and the sparkles that did not
// come into view. The page and the alerts have all of it. A Run goes by what it
// saw itself; of an earlier one it knows when the last roll was sent, a roll
// with no answer yet (#790), and what to try last.

import { hasLeft } from "../../../../shared/research/due-now";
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
  const NOTHING: ResearchTripState = { rolls: null, notSeen: [], found: [] };
  /** Of every trip, and of this Run's. */
  let [all, own] = [NOTHING, NOTHING];
  let lastRollAt: number | null = null;
  let open: OpenRoll | null = null;
  let character: number | null = null;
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
    all = next(all);
    publish(all);
  };
  const forget = (): void => {
    all = own = NOTHING;
    publish(all);
  };

  return {
    /** A Run begins: what an earlier one saw is for a newer Save to say. */
    newRun: (): void => {
      own = NOTHING;
    },
    /** Whether a Save built at `builtAt` shows every roll that was sent. */
    isSure: (builtAt: number): boolean =>
      lastRollAt === null || builtAt > lastRollAt + SAVE_TRAVEL_MS,
    /** When the last roll was sent; 0 for none. */
    sentAt: (): number => lastRollAt ?? 0,
    /** The first time a Save can show the last roll. */
    shownFrom: (): number =>
      lastRollAt === null ? 0 : lastRollAt + SAVE_TRAVEL_MS,
    /** Whose trips these are: another active character starts anew. A roll with
     *  no answer yet stays open. */
    belongsTo: (active: number): void => {
      if (character !== null && character !== active) {
        forget();
      }
      character = active;
    },
    /** After a Game restart (#457): rolls and finds may be lost. */
    forgetGame: (): void => {
      open = null;
      lastRollAt = null;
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
      open = roll;
      lastRollAt = roll.sentAt;
    },
    rollAnswered: (): void => {
      open = null;
    },
    trip: (now: number): TripMemory => ({
      notSeen: at(own, now).notSeen.map(({ observation }) => observation),
      found: own.found,
    }),
    /** Those any Run of today marked: a new Run tries them last, so that one
     *  that never works does not keep it from the others. */
    markedToday: (now: number): Set<number> =>
      new Set(at(all, now).notSeen.map(({ observation }) => observation)),
    /** A Save with the character on another map ends a mark for good. One of
     *  another character says nothing of these trips. */
    sawMap: (saved: {
      character: number | null;
      currentMap: number | null;
      receivedAt: number;
    }): void => {
      if (character !== null && saved.character !== character) {
        return;
      }
      const notSeen = all.notSeen.filter(
        (one) => !hasLeft(one, saved.currentMap, saved.receivedAt)
      );
      if (notSeen.length < all.notSeen.length) {
        all = { ...all, notSeen };
        publish(all);
      }
    },
    sawRolls: (left: number, now: number, resetAt: number): void =>
      saw(now, () => ({ rolls: { left, seenAt: now, until: resetAt } })),
    foundOne: (observation: number, now: number): void =>
      saw(now, ({ found }) => ({
        found: [...new Set([...found, observation])],
      })),
    /** A trip could not get to it, see its sparkles or roll there. With
     *  `onMap` that may be otherwise from another map. */
    didNotSee: (
      observation: number,
      now: number,
      resetAt: number,
      onMap: number | null = null
    ): void =>
      saw(now, ({ notSeen }) => ({
        notSeen: [
          ...notSeen.filter((one) => one.observation !== observation),
          {
            observation,
            until: resetAt,
            ...(onMap !== null && { onMap: { map: onMap, seenAt: now } }),
          },
        ],
      })),
  };
};

export type ResearchTripMemory = ReturnType<typeof createTripMemory>;
