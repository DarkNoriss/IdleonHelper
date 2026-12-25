// What the Daily Auto keeps on disk (#675, ADR 0091): whether it is on, the
// switch of each entry, and how the steps of the Game day ended.
import { readFileSync } from "node:fs";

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
  /** When it goes on, after "more today"; by our clock. */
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

export type KeptDaily = {
  version: typeof VERSION;
  isOn: boolean;
  /** By entry id, only those that the player set. */
  switches: Record<string, boolean>;
  day: DayRecord | null;
  /** Scripts whose Auto the Daily Auto still has to start. */
  toStart: string[];
  /** Scripts whose Auto was put in the Queue for one plan by the button; it is
   *  taken out again after its step, or at the next app start. */
  borrowed: string[];
};

export const NOTHING_KEPT: KeptDaily = {
  version: VERSION,
  isOn: false,
  switches: {},
  day: null,
  toStart: [],
  borrowed: [],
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
  isTime(value.againAt) &&
  isTime(value.startedAt) &&
  isTime(value.endedAt);

const isDay = (value: unknown): value is DayRecord =>
  isObject(value) &&
  Number.isFinite(value.resetAt) &&
  Number.isFinite(value.startedAt) &&
  isObject(value.steps) &&
  Object.values(value.steps).every(isStep);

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
  const kept = JSON.parse(text) as unknown;
  if (
    !isObject(kept) ||
    kept.version !== VERSION ||
    typeof kept.isOn !== "boolean" ||
    !isObject(kept.switches) ||
    !Object.values(kept.switches).every((on) => typeof on === "boolean") ||
    !(kept.day === null || isDay(kept.day)) ||
    !areTexts(kept.toStart) ||
    !areTexts(kept.borrowed)
  ) {
    throw new Error("it is not in the form the app writes");
  }
  return kept as KeptDaily;
};
