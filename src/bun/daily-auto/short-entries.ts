// What the Daily Auto goes by for the short entries (#676, ADR 0092): their
// bounds, and what the Run of a visit leaves behind.
import type { RunEnd } from "../queue/run-asks";
import { type AutoResult, nextRunAtOf } from "../scripts/define-script";
import type { ShortRecord, VisitsRecord } from "./kept-daily";

const MINUTE_MS = 60_000;

/** Of the shortest gap that the player can set. */
export const LEAST_GAP_MINUTES = 5;
export const MOST_GAP_MINUTES = 240;
/** In a Game day; one with the gap of 15 minutes has 96. It only stops what
 *  would go on for ever. */
export const MOST_VISITS = 100;
/** So many Runs for an entry without its work done, one after another, and it
 *  is left for the Game day. */
export const MOST_MISSES = 3;
/** A Run that a freeze or a pause stopped comes again so often. */
export const MOST_AGAIN = 1;
/** So long before the reset an entry no longer waits for its Daily step. */
export const BEFORE_RESET_MS = 30 * MINUTE_MS;
/** For a failure that does not say when its Auto comes back. */
const FAILED_WAIT_MS = 15 * MINUTE_MS;

/** What the Daily Auto knows of a short entry. */
export type ShortEntry = {
  readonly id: string;
  readonly name: string;
  readonly page: string;
  readonly spends: string;
  /** The Daily step it does a part of; null for none. */
  readonly step: string | null;
  readonly script: {
    readonly id: string;
    readonly jobs: readonly string[] | "all";
  };
  /** Whether it is on until the player sets its switch. */
  readonly startsOn: boolean;
};

export const isGap = (minutes: number): boolean =>
  Number.isInteger(minutes) &&
  minutes >= LEAST_GAP_MINUTES &&
  minutes <= MOST_GAP_MINUTES;

/** The only jobs of one Run for these entries; undefined for all. */
export const jobsOf = (
  entries: readonly ShortEntry[]
): readonly string[] | undefined => {
  const jobs: string[] = [];
  for (const { script } of entries) {
    if (script.jobs === "all") {
      return undefined;
    }
    jobs.push(...script.jobs);
  }
  return [...new Set(jobs)];
};

/** What the Run says it did leaves some of the entry's jobs out: its Auto
 *  refused them. */
const isRefused = (result: unknown, { script }: ShortEntry): boolean => {
  const did = (result as Partial<AutoResult> | null | undefined)?.jobs;
  return (
    did !== undefined &&
    (script.jobs === "all" || !script.jobs.every((job) => did.includes(job)))
  );
};

/** How a Run left one of the entries it was asked for. */
export const afterVisit = (
  before: ShortRecord,
  end: RunEnd,
  entry: ShortEntry,
  now: number
): ShortRecord => {
  const ended: ShortRecord = { ...before, waitsUntil: null, endedAt: now };
  /** The Auto's own wait, before which the entry is not asked for again. */
  const waitsUntil =
    (end.how === "completed" ? nextRunAtOf(end.result) : undefined) ??
    now + FAILED_WAIT_MS;
  const failed = (why: string, mayTryAgain = true): ShortRecord => ({
    ...ended,
    last: "failed",
    why,
    waitsUntil,
    misses: before.misses + 1,
    isLeft: !mayTryAgain,
  });
  switch (end.how) {
    case "completed": {
      if (isRefused(end.result, entry)) {
        return failed("its Auto did not take it on");
      }
      const work = (end.result as Partial<AutoResult> | null | undefined)?.work;
      switch (work?.kind) {
        case "done":
          return { ...ended, last: "done", why: null, misses: 0 };
        case "nothingDue":
          return {
            ...ended,
            last: "nothingDue",
            why: work.why,
            misses: before.misses + 1,
          };
        case "moreToday":
          return { ...ended, last: "more", why: work.why, waitsUntil };
        case "failed":
          return failed(work.why, work.mayTryAgain);
        case "away":
          // No miss: nothing was tried.
          return { ...failed(work.why), misses: before.misses };
        default:
          return failed("its Run did not say how its work ended", false);
      }
    }
    case "failed":
      return failed(end.error);
    case "cut-off":
      return failed("the game froze under it");
    case "cancelled":
      return failed("its Run was stopped");
    case "removed":
      return failed("its Auto was taken out of the Queue");
  }
};

/** A new Game day: only the wait after a failure goes on. */
export const forNewDay = (visits: VisitsRecord): VisitsRecord => ({
  ...visits,
  count: 0,
  entries: Object.fromEntries(
    Object.entries(visits.entries).map(([id, entry]) => [
      id,
      { ...entry, misses: 0, isLeft: false },
    ])
  ),
});

/** With the PC's clock set back since the last visit, its end lies ahead and
 *  would keep the next one away for as long: the gap then counts from now, and
 *  a wait by that clock is over. */
export const byThisClock = (
  visits: VisitsRecord,
  now: number
): VisitsRecord => ({
  ...visits,
  endedAt: visits.endedAt === null ? null : Math.min(visits.endedAt, now),
  entries: Object.fromEntries(
    Object.entries(visits.entries).map(([id, entry]) => [
      id,
      entry.endedAt > now
        ? { ...entry, endedAt: now, waitsUntil: null }
        : entry,
    ])
  ),
});
