// What the Daily Auto keeps on disk (#675, #676, ADR 0091): whether it is on,
// the switch of each entry, how the steps of the Game day ended, and the visits
// for short entries.
import { readFileSync } from "node:fs";
import { isGap } from "./short-entries";

export const KEPT_DAILY_FILE = "daily-auto.json";
const VERSION = 1;

const STATES = [
  "waiting",
  /** Asked of the Queue; its Run has not started. */
  "asked",
  "playing",
  /** It said "more today". */
  "more",
  "done",
  "nothingDue",
  "failed",
  "skipped",
] as const;
export type KeptStepState = (typeof STATES)[number];

export type StepRecord = {
  state: KeptStepState;
  why: string | null;
  /** How often it failed this Game day. */
  failures: number;
  /** Of the last failure; it holds for this Game day only. */
  mayTryAgain: boolean;
  /** How many of its Runs this Game day did only a part of its jobs;
   *  none when left out. */
  parts?: number;
  /** When it goes on, after "more today", or is asked for again while it waits
   *  for another Auto to bring the character back; by our clock. */
  againAt: number | null;
  /** Of its first Run and its last end, by our clock. */
  startedAt: number | null;
  endedAt: number | null;
};

export type DayRecord = {
  /** The daily reset that ends it, by the game's clock, in seconds. */
  resetAt: number;
  /** By our clock. */
  startedAt: number;
  /** By entry id; one that is not there waits. */
  steps: Record<string, StepRecord>;
};

const SHORT_ENDS = ["done", "nothingDue", "more", "failed"] as const;

/** How the last Run for a short entry left it. */
export type ShortRecord = {
  last: (typeof SHORT_ENDS)[number];
  why: string | null;
  /** By our clock. */
  endedAt: number;
  /** Not asked for again before that; by our clock. */
  waitsUntil: number | null;
  /** Runs one after another that did not do its work. */
  misses: number;
  /** Its Run said that another one this Game day is not safe. */
  isLeft: boolean;
};

export type VisitsRecord = {
  /** The shortest gap from the end of one visit to the start of the next. */
  gapMinutes: number;
  /** When the last visit ended, or was asked for, by our clock. */
  endedAt: number | null;
  /** In the Game day of `day`. */
  count: number;
  /** By entry id, those that had a Run. */
  entries: Record<string, ShortRecord>;
};

export type KeptDaily = {
  version: typeof VERSION;
  isOn: boolean;
  /** By entry id, only those that the player set. */
  switches: Record<string, boolean>;
  day: DayRecord | null;
  /** Scripts whose Auto the Daily Auto still has to start. */
  toStart: string[];
  visits: VisitsRecord;
};

const NO_VISITS: VisitsRecord = {
  gapMinutes: 15,
  endedAt: null,
  count: 0,
  entries: {},
};

export const NOTHING_KEPT: KeptDaily = {
  version: VERSION,
  isOn: false,
  switches: {},
  day: null,
  toStart: [],
  visits: NO_VISITS,
};

export const WAITING: StepRecord = {
  state: "waiting",
  why: null,
  failures: 0,
  mayTryAgain: true,
  againAt: null,
  startedAt: null,
  endedAt: null,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isTime = (value: unknown): boolean =>
  value === null || Number.isFinite(value);
const areTexts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((one) => typeof one === "string");

const isStep = (value: unknown): value is StepRecord =>
  isObject(value) &&
  STATES.includes(value.state as KeptStepState) &&
  (value.why === null || typeof value.why === "string") &&
  Number.isFinite(value.failures) &&
  typeof value.mayTryAgain === "boolean" &&
  (value.parts === undefined || Number.isFinite(value.parts)) &&
  isTime(value.againAt) &&
  isTime(value.startedAt) &&
  isTime(value.endedAt);

const isDay = (value: unknown): value is DayRecord =>
  isObject(value) &&
  Number.isFinite(value.resetAt) &&
  Number.isFinite(value.startedAt) &&
  isObject(value.steps) &&
  Object.values(value.steps).every(isStep);

const isShort = (value: unknown): value is ShortRecord =>
  isObject(value) &&
  SHORT_ENDS.includes(value.last as ShortRecord["last"]) &&
  (value.why === null || typeof value.why === "string") &&
  Number.isFinite(value.endedAt) &&
  isTime(value.waitsUntil) &&
  Number.isFinite(value.misses) &&
  typeof value.isLeft === "boolean";

const areVisits = (value: unknown): value is VisitsRecord =>
  isObject(value) &&
  isGap(value.gapMinutes as number) &&
  isTime(value.endedAt) &&
  Number.isFinite(value.count) &&
  isObject(value.entries) &&
  Object.values(value.entries).every(isShort);

/** What is on disk, or nothing when there is no file. Throws when it does not
 *  read as a whole: a part of it could miss what was played or turned off. */
export const readKeptDaily = (file: string): KeptDaily => {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return NOTHING_KEPT;
    }
    throw error;
  }
  const read = JSON.parse(text) as unknown;
  // An app from before the short entries wrote nothing of them.
  const kept =
    isObject(read) && read.visits === undefined
      ? { ...read, visits: NO_VISITS }
      : read;
  if (
    !isObject(kept) ||
    kept.version !== VERSION ||
    typeof kept.isOn !== "boolean" ||
    !isObject(kept.switches) ||
    !Object.values(kept.switches).every((on) => typeof on === "boolean") ||
    !(kept.day === null || isDay(kept.day)) ||
    !areTexts(kept.toStart) ||
    !areVisits(kept.visits)
  ) {
    throw new Error("it is not in the form the app writes");
  }
  return kept as KeptDaily;
};
