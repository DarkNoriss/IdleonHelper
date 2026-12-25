/**
 * When the Cog hunt goes on, closes and ends (#668, ADR 0083), decided at the
 * start of each Run by what a new Save shows. It plans nothing and never reads
 * the clock. Times are in ms by our clock.
 */
import type { CogBoardGoal } from "./goal";

const MINUTE_MS = 60_000;

/** So many rounds in a row whose new Cogs gained nothing. */
export const HUNT_ROUNDS_WITHOUT_GAIN = 5;
/** From the hunt's first input on, the waits counted. */
export const HUNT_TIME_MS = 60 * MINUTE_MS;
/** This many free Spare places above those kept free make collecting worth it,
 *  for the hunt and for Construction Auto. */
export const HUNT_ROOM = 10;
/** How long a hunt that is closing waits for a newer Save. */
export const HUNT_CLOSING_WAIT_MS = 10 * MINUTE_MS;
/** A hunt that was taken out of the Queue between two Runs never says that it
 *  ended. After its time and this it counts as over. */
const LAPSES_MS = 30 * MINUTE_MS;

/** What a hunt does; Buildings and Flags stay with Construction Auto. */
export const HUNT_JOBS = ["trash", "board", "collect"] as const;
export type HuntJob = (typeof HUNT_JOBS)[number];

/** Why a hunt collects no more; the first that holds. */
export type HuntReason = "noGain" | "time" | "littleRoom" | "nothingCollected";

/** What the hunt keeps from Run to Run. */
export type HuntCounts = {
  /** Its first Run. */
  begunAt: number;
  /** Null before its first input. */
  startedAt: number | null;
  /** Rounds in which something was done. */
  rounds: number;
  /** In a row, with new Cogs that a Save has shown since. */
  withoutGain: number;
  /** Whether Cogs were collected that no look has seen yet. */
  hasNewCogs: boolean;
  /** By the last round; null before it, and when it broke off. */
  collectedLast: number | null;
  /** Whether a round has collected to its end. */
  hasCollected: boolean;
  /** Null while it still collects. */
  closing: {
    reason: HuntReason;
    /** The last change in the game, from which it waits for a Save. */
    since: number;
    /** A closing Run has laid the board: one more only trashes. */
    isLaid: boolean;
  } | null;
};

export const newHunt = (now: number): HuntCounts => ({
  begunAt: now,
  startedAt: null,
  rounds: 0,
  withoutGain: 0,
  hasNewCogs: false,
  collectedLast: null,
  hasCollected: false,
  closing: null,
});

/** Whether the time to collect is over. */
export const isHuntTimeUp = (
  { begunAt, startedAt }: HuntCounts,
  now: number
): boolean => now >= (startedAt ?? begunAt) + HUNT_TIME_MS;

export const isHuntLapsed = (
  { begunAt, startedAt }: HuntCounts,
  now: number
): boolean => now >= (startedAt ?? begunAt) + HUNT_TIME_MS + LAPSES_MS;

/** What a look at a new Save found. */
export type HuntLooked = {
  /** Whether the plan gains enough to be laid. */
  isGain: boolean;
  /** Free Spare places above those kept free, once the Surplus Cogs are gone. */
  room: number;
  now: number;
};

/** The counts after a look, `closing` set once a reason to end holds. */
export const afterLook = (
  counts: HuntCounts,
  { isGain, room, now }: HuntLooked
): HuntCounts => {
  const withoutGain = isGain
    ? 0
    : counts.withoutGain + Number(counts.hasNewCogs);
  const reason: HuntReason | null =
    withoutGain >= HUNT_ROUNDS_WITHOUT_GAIN
      ? "noGain"
      : counts.startedAt !== null && isHuntTimeUp(counts, now)
        ? "time"
        : room < HUNT_ROOM
          ? "littleRoom"
          : counts.collectedLast === 0
            ? "nothingCollected"
            : null;
  return {
    ...counts,
    withoutGain,
    hasNewCogs: false,
    closing:
      counts.closing ??
      (reason === null ? null : { reason, since: now, isLaid: false }),
  };
};

/** The jobs of this Run, after its look. */
export const huntJobs = (
  { closing }: HuntCounts,
  { isGain, trashable }: { isGain: boolean; trashable: number }
): { trash: boolean; board: boolean; collect: boolean } => ({
  trash: trashable > 0,
  board: isGain && closing?.isLaid !== true,
  collect: closing === null,
});

/** The Cogs that may go by the plan of one Cog board goal, by their place. */
export type HuntList = { goal: CogBoardGoal; places: readonly number[] };

/** The places that are on one list and not on another one: with any, nothing
 *  is trashed. */
export const listsDifferAt = (lists: readonly HuntList[]): number[] => {
  const all = new Set(lists.flatMap(({ places }) => places));
  return [...all]
    .filter((place) => lists.some(({ places }) => !places.includes(place)))
    .sort((a, b) => a - b);
};
