// The Daily Auto as the main process publishes it (#675, #676, ADR 0090 to 0094).

export type DailyStepState =
  /** Its switch is off: the player does it. */
  | "off"
  /** With `againAt`: another Auto has the character, and it is asked for again
   *  then. */
  | "waiting"
  /** Asked of the Queue, or the first one that will be. */
  | "next"
  | "now"
  /** A Run of it is over and it is not: it goes on at `againAt`. */
  | "goesOn"
  | "done"
  | "nothingDue"
  | "failed"
  | "skipped";

export type DailyStepShown = {
  id: string;
  name: string;
  /** A page id. */
  page: string;
  /** What it may spend, in words. */
  spends: string;
  isOn: boolean;
  state: DailyStepState;
  /** For the player to read, never to match on. */
  why: string | null;
  /** By our clock. */
  againAt: number | null;
  /** It failed and is tried once more after the last one. */
  isTriedAgain: boolean;
};

export type DailyShortShown = {
  id: string;
  name: string;
  /** A page id. */
  page: string;
  /** What it may spend, in words. */
  spends: string;
  isOn: boolean;
  state:
    /** Its switch is off: the player does it. */
    | "off"
    /** Asked of the Queue; its Run has not started. */
    | "next"
    | "now"
    /** By the Due list; a visit has not come yet. */
    | "due"
    | "notDue"
    | "notKnown";
  /** What keeps a visit away, and how the last Run went when it did not go
   *  well; for the player to read, never to match on. */
  why: string | null;
};

/** The next visit for short entries, as far as it can be told. */
export type NextVisit = {
  /** By our clock, not sooner; null for as soon as the game is free. */
  at: number | null;
  /** Of the entries it is for. */
  names: readonly string[];
  /** It may well be sooner. */
  atMost: boolean;
};

export type DailyAutoProblem =
  /** Another app that runs owns the data folder: this one plays no plan. */
  | "other-app"
  /** It could not be told whether another app does; the same follows. */
  | "no-mark"
  /** What was kept does not read: the Daily Auto is off. */
  | "unreadable"
  /** The day's record could not be written: no step is asked for until it is. */
  | "not-kept"
  /** The Due list has not told of the next step for too long: the Autos look by
   *  themselves until it does. */
  | "list-silent"
  /** What was left of "run today's now" was not played in time and was dropped. */
  | "button-late";

export type DailyAutoState = {
  isOn: boolean;
  problem: DailyAutoProblem | null;
  plan:
    | "off"
    /** Until the game wrote a Save after the app start. */
    | "waitsForSave"
    | "playing"
    /** Nothing is left to play this Game day. */
    | "over";
  /** Such a Save is there, so the steps are those of this Game day. */
  isDayKnown: boolean;
  /** "Run today's now" would play something that is not played anyway. */
  canRunNow: boolean;
  /** In the order of the day; empty when this app plays no plan. */
  steps: readonly DailyStepShown[];
  /** The short entries, played whenever they are due; empty as above. */
  shorts: readonly DailyShortShown[];
  /** The shortest gap from the end of one visit to the start of the next. */
  gapMinutes: number;
  /** null while none can be told. */
  nextVisit: NextVisit | null;
};
