/**
 * Whether the Sushi Station's Daily step is due (#674): Auto has work at all
 * times, so for the day it is once, after each daily reset. Times are in ms by
 * our clock.
 */
import type { DueWords } from "../research/due-words";

const DAY_MS = 24 * 60 * 60_000;

export type SushiDueInput = {
  /** When the last Cycle that ran to its sleep was started: a Run counts for
   *  the Game day in which it started (#675). null before one. */
  lastCycleAt: number | null;
  /** The next daily reset by the Save, which may have passed since. */
  resetAt: number | null;
  now: number;
};

export type SushiVerdict =
  | { due: true; why: "noCycle" }
  | { due: false; why: "cycleToday" }
  | { due: null; why: "resetUnknown" | "newDayUnseen" };

export const decideDue = ({
  lastCycleAt,
  resetAt,
  now,
}: SushiDueInput): SushiVerdict => {
  if (resetAt === null) {
    return { due: null, why: "resetUnknown" };
  }
  if (now >= resetAt) {
    return { due: null, why: "newDayUnseen" };
  }
  return lastCycleAt !== null && lastCycleAt >= resetAt - DAY_MS
    ? { due: false, why: "cycleToday" }
    : { due: true, why: "noCycle" };
};

const WORDS: Record<SushiVerdict["why"], string> = {
  noCycle:
    "no Cycle that Auto started since the daily reset has run to its end",
  cycleToday:
    "a Cycle that Auto started since the daily reset has run to its end",
  resetUnknown: "the Save does not say when the daily reset is",
  newDayUnseen: "the daily reset has passed, and no newer Save shows it yet",
};

export const dueWords = ({ due, why }: SushiVerdict): DueWords => ({
  state: due ? "due" : due === null ? "not known" : "not due",
  why: WORDS[why],
});
