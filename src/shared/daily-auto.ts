// The Daily Auto as the main process publishes it (#675, ADR 0090 to 0094).

export type DailyStepState =
  /** Its switch is off: the player does it. */
  | "off"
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
  /** "Run today's now" could start nothing in time and was dropped. */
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
};
