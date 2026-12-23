// Auto sessions as data (#250, #416), common to every Script that keeps one
// summary per Run: what the store lists, and a summary as it lands.

/** What the store needs of a summary: when its Run started and ended. */
export type SessionSummary = {
  readonly start: number;
  readonly end: number;
};

/** One Auto session (one Auto Queue item) as the store lists it. */
export type SessionInfo = {
  /** The Queue item's id. */
  readonly id: string;
  readonly start: number;
  readonly end: number;
  readonly cycles: number;
};

/** A summary as it lands, with its session. */
export type SummaryAdded<Summary extends SessionSummary> = {
  readonly sessionId: string;
  readonly summary: Summary;
};
