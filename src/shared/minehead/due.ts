/**
 * What is due in Minehead now, and why, or why not; and when Minehead Auto
 * runs next (#571, #546). One decision for Minehead Auto and the page alike.
 * Pure and cheap: it plans nothing and never reads the clock. Times are in ms,
 * by our clock unless they say the game's.
 */
import type { MineheadSave } from "@/types/minehead";
import type { MineheadState, MineheadUnread } from "@/types/scripts";
import type { Whereabouts } from "@/types/whereabouts";
import { openWorlds } from "../research/trip";
import { townOf } from "../research/world-map";
import { OPPONENTS } from "./tables";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** A look takes no input. */
const LONGEST_WAIT_MS = 60 * MINUTE_MS;
/** For the Save that shows the new day. */
const NEW_DAY_WAIT_MS = 5 * MINUTE_MS;
/** After a Run that used up its time, for the games it did not start. */
const TIME_UP_WAIT_MS = MINUTE_MS;
const NO_SAVE_WAIT_MS = 5 * MINUTE_MS;
/** At the start of the app, until the first Save of its own comes. */
const OLD_SAVE_WAIT_MS = MINUTE_MS;

/** For `backOffWait`: after a Run that failed or left a game standing, and
 *  after one that Frozen Frames ended. */
export const FAILED_WAIT = { firstMinutes: 5, maxMinutes: 60 } as const;
export const FROZEN_WAIT = { firstMinutes: 1, maxMinutes: 10 } as const;

/** So many Runs in a row without the same number: no more that day. */
export const UNREAD_RUNS = 3;

const MINEHEAD_WORLD = 7;

/** Minehead Auto's jobs, in the order it does them. */
export type MineheadJob = "finish" | "buy" | "play";

/** What Minehead Auto does; the rest is the player's. */
export type MineheadSwitches = {
  readonly play: boolean;
  readonly buy: boolean;
};

export const ALL_JOBS: MineheadSwitches = { play: true, buy: true };

/** Why a character cannot go to the World 7 town. */
export type StaysPut = "teleport-bane" | "in-form" | "world-closed";

/** What the Save says that the decision needs. null is not known. */
export type DueSave = {
  open: boolean | null;
  allBeaten: boolean | null;
  triesLeft: number | null;
  /** The game's clock when it wrote the Save. */
  clock: number | null;
  /** The daily reset by the game's clock. */
  reset: number | null;
  /** When the app got the Save. The game's clock can be slow, so the time to
   *  the reset counts from here. */
  receivedAt: number | null;
  /** null when it can go, or stands there. */
  staysPut: StaysPut | "unknown" | null;
};

/** Something that holds until the next daily reset. */
export type OnDay = {
  at: number;
  /** The next reset then, by the game's clock; null when not known. */
  reset: number | null;
};

/** What the last Runs saw and left. */
export type Remembered = Pick<
  MineheadState,
  "unfinished" | "triesSeen" | "unread" | "buyingStoppedAt"
> & {
  /** The last trip only to buy. */
  boughtOn?: OnDay | null;
};

/** What the decision needs of a plan for that Save. */
export type DuePlan =
  | { readonly buys: readonly unknown[]; readonly savingFor: unknown }
  | "pending"
  | "failed";

export type DueReason =
  | { kind: "unfinished" }
  | { kind: "tries"; count: number }
  /** Before the daily tries are played, or on a trip of its own when playing
   *  is the player's. */
  | { kind: "buys"; count: number; before: "tries" | null };

export type NotDueReason =
  | {
      kind:
        /** The player's: its switch is off. */
        | "off"
        | "noGame"
        /** With playing off, a game that the app did not begin is left alone. */
        | "playersGame"
        | "notOpen"
        | "allBeaten"
        | "noTry"
        /** The reset has passed, and the new tries are not known yet. */
        | "oldTries"
        /** The Hits of a game did not fit the rules. */
        | "buyingStopped"
        | "savingUp"
        | "nothingToBuy"
        | "waitsForTries"
        | "boughtToday";
    }
  | { kind: "staysPut"; why: StaysPut }
  | { kind: "unread"; numbers: string[] };

export type UnknownReason = {
  kind:
    | "openUnknown"
    | "beatenUnknown"
    | "whereUnknown"
    | "triesUnknown"
    | "planning"
    | "noPlan";
};

/** `due` is null when it cannot be told; Minehead Auto then leaves the job. */
export type Verdict =
  | { due: true; why: DueReason }
  | { due: false; why: NotDueReason }
  | { due: null; why: UnknownReason };

export type Verdicts = Record<MineheadJob, Verdict>;

const due = (why: DueReason): Verdict => ({ due: true, why });
const notDue = (why: NotDueReason): Verdict => ({ due: false, why });
const unknown = (kind: UnknownReason["kind"]): Verdict => ({
  due: null,
  why: { kind },
});

// ── What is known ───────────────────────────────────────────────────────────

/** Why the active character cannot be sent to Minehead and back. */
const staysPutOf = (whereabouts: Whereabouts | null): DueSave["staysPut"] => {
  if (whereabouts === null) {
    return "unknown";
  }
  if (whereabouts.currentMap === townOf(MINEHEAD_WORLD)) {
    return null;
  }
  if (whereabouts.carriesTeleportBane) {
    return "teleport-bane";
  }
  if (whereabouts.isInForm) {
    return "in-form";
  }
  return openWorlds(whereabouts) < MINEHEAD_WORLD ? "world-closed" : null;
};

/** The next daily reset by the game's clock. */
export const resetByGameClock = ({
  gameClock,
  secondsToReset,
}: Pick<MineheadSave, "gameClock" | "secondsToReset">): number | null =>
  gameClock === null || secondsToReset === null
    ? null
    : (gameClock + secondsToReset) * 1000;

/** @param receivedAt - When the app got the Save. */
export const dueSaveOf = (
  save: MineheadSave,
  whereabouts: Whereabouts | null,
  receivedAt: number | null
): DueSave => ({
  open: save.open,
  allBeaten:
    save.opponentsBeaten === null
      ? null
      : save.opponentsBeaten >= OPPONENTS.length,
  triesLeft: save.triesLeft,
  clock: save.gameClock === null ? null : save.gameClock * 1000,
  reset: resetByGameClock(save),
  receivedAt,
  staysPut: staysPutOf(whereabouts),
});

/** The daily tries left: those seen in the game stand until a newer Save drops
 *  them (`saveCame` of the Script's memory). */
export const triesLeftNow = (
  saved: number | null,
  seen: { left: number } | null | undefined
): number | null => seen?.left ?? saved;

/** The daily reset by our clock; it may have passed. */
const resetAt = ({ clock, reset, receivedAt }: DueSave): number | null =>
  clock === null || reset === null || receivedAt === null
    ? null
    : receivedAt + reset - clock;

/** The next daily reset after `now` by our clock. */
export const nextResetAt = (save: DueSave, now: number): number | null => {
  const reset = resetAt(save);
  return reset === null || reset > now
    ? reset
    : reset + Math.ceil((now + 1 - reset) / DAY_MS) * DAY_MS;
};

/** Whether the tries known are of a day that is over: the Save is from before a
 *  reset that has passed, or they were seen before the reset the Save is from
 *  after. */
const areTriesOld = (
  save: DueSave,
  { triesSeen }: Remembered,
  now: number
): boolean => {
  const next = resetAt(save);
  if (next === null) {
    return false;
  }
  return next <= now
    ? triesSeen === null || triesSeen.seenAt < next
    : triesSeen !== null && triesSeen.seenAt < next - DAY_MS;
};

/** Whether the day of something has not ended by the Save: the reset counts
 *  once a Save from after it is there. */
const isSameDay = (
  { at, reset }: OnDay,
  { clock }: DueSave,
  now: number
): boolean =>
  reset === null || clock === null ? now < at + DAY_MS : clock < reset;

/** The numbers that did not read in too many Runs in a row, while they hold
 *  the playing up. */
const unreadNumbers = (
  { unread }: Remembered,
  save: DueSave,
  now: number
): string[] =>
  unread === null || !isSameDay(unread, save, now)
    ? []
    : Object.entries(unread.runs).flatMap(([name, runs]) =>
        runs >= UNREAD_RUNS ? [name] : []
      );

/** After a Run that could not read these numbers. One that read is no longer
 *  counted, as the Runs are to be in a row. */
export const unreadAfter = (
  before: MineheadUnread | null,
  numbers: readonly string[],
  day: OnDay
): MineheadUnread => ({
  ...day,
  runs: Object.fromEntries(
    numbers.map((name) => [name, (before?.runs[name] ?? 0) + 1])
  ),
});

// ── The jobs ────────────────────────────────────────────────────────────────

export type DueInput = {
  save: DueSave;
  remembered: Remembered;
  plan: DuePlan;
  now: number;
  /** All on when left out. */
  switches?: MineheadSwitches;
};

type Known = Required<DueInput>;

/** Nothing is done in Minehead then, but for a game that stands. */
const shutReason = ({
  open,
  allBeaten,
  staysPut,
}: DueSave): NotDueReason | null => {
  if (open === false) {
    return { kind: "notOpen" };
  }
  if (allBeaten === true) {
    return { kind: "allBeaten" };
  }
  return staysPut === null || staysPut === "unknown"
    ? null
    : { kind: "staysPut", why: staysPut };
};

const shutOrUnknown = (save: DueSave): Verdict | null => {
  const shut = shutReason(save);
  if (shut !== null) {
    return notDue(shut);
  }
  if (save.open === null) {
    return unknown("openUnknown");
  }
  if (save.allBeaten === null) {
    return unknown("beatenUnknown");
  }
  return save.staysPut === "unknown" ? unknown("whereUnknown") : null;
};

const finishDue = ({ remembered: { unfinished }, switches }: Known): Verdict =>
  unfinished === null
    ? notDue({ kind: "noGame" })
    : switches.play || unfinished.byApp
      ? due({ kind: "unfinished" })
      : notDue({ kind: "playersGame" });

const playDue = ({ save, remembered, switches, now }: Known): Verdict => {
  if (!switches.play) {
    return notDue({ kind: "off" });
  }
  const shut = shutOrUnknown(save);
  if (shut !== null) {
    return shut;
  }
  const left = triesLeftNow(save.triesLeft, remembered.triesSeen);
  if (left === null) {
    return unknown("triesUnknown");
  }
  if (left <= 0) {
    return notDue({
      kind: areTriesOld(save, remembered, now) ? "oldTries" : "noTry",
    });
  }
  const numbers = unreadNumbers(remembered, save, now);
  return numbers.length > 0
    ? notDue({ kind: "unread", numbers })
    : due({ kind: "tries", count: left });
};

/** A Minehead upgrade does nothing until the next game, so while playing is on buying
 *  alone is no reason for a trip. */
const buyDue = (
  { save, remembered, plan, switches, now }: Known,
  finish: Verdict,
  play: Verdict
): Verdict => {
  if (!switches.buy) {
    return notDue({ kind: "off" });
  }
  const shut = shutOrUnknown(save);
  if (shut !== null) {
    return shut;
  }
  if (remembered.buyingStoppedAt !== null) {
    return notDue({ kind: "buyingStopped" });
  }
  // The shop cannot be opened while it stands
  if (finish.due === false && finish.why.kind === "playersGame") {
    return finish;
  }
  if (typeof plan !== "string" && plan.buys.length === 0) {
    return notDue({
      kind: plan.savingFor === null ? "nothingToBuy" : "savingUp",
    });
  }
  if (switches.play && play.due === null) {
    return play;
  }
  if (switches.play && !play.due) {
    return notDue({ kind: "waitsForTries" });
  }
  const { boughtOn } = remembered;
  if (!switches.play && boughtOn && isSameDay(boughtOn, save, now)) {
    return notDue({ kind: "boughtToday" });
  }
  return typeof plan === "string"
    ? unknown(plan === "pending" ? "planning" : "noPlan")
    : due({
        kind: "buys",
        count: plan.buys.length,
        before: switches.play ? "tries" : null,
      });
};

/** Which jobs are due now, each with its reason. */
export const decideDue = (input: DueInput): Verdicts => {
  const known = { ...input, switches: input.switches ?? ALL_JOBS };
  const finish = finishDue(known);
  const play = playDue(known);
  return { finish, play, buy: buyDue(known, finish, play) };
};

// ── The next Run ────────────────────────────────────────────────────────────

/** How a Run ended. */
export type RunEnd =
  /** Nothing was due, or all of it is done. */
  | { kind: "done" }
  /** It started no new game, for the other Scripts' sake. */
  | { kind: "timeUp" }
  /** `backOffWait` with FAILED_WAIT, or with FROZEN_WAIT. */
  | { kind: "failed" | "stands" | "frozen"; waitMinutes: number }
  /** There is none, or only one from before the app started. */
  | { kind: "noSave" | "oldSave" };

export type NextRun = {
  at: number;
  why:
    | Exclude<RunEnd["kind"], "done">
    /** The daily reset. */
    | "reset"
    | "oldTries"
    /** At the reset too: a number did not read in too many Runs. */
    | "unread"
    /** Without input. */
    | "look";
};

/** When Minehead Auto comes back, and why (#546). */
export const nextRun = ({
  save,
  remembered,
  switches = ALL_JOBS,
  now,
  end,
}: Omit<DueInput, "plan"> & { end: RunEnd }): NextRun => {
  switch (end.kind) {
    case "noSave":
      return { at: now + NO_SAVE_WAIT_MS, why: end.kind };
    case "oldSave":
      return { at: now + OLD_SAVE_WAIT_MS, why: end.kind };
    case "timeUp":
      return { at: now + TIME_UP_WAIT_MS, why: end.kind };
    case "frozen":
    case "stands":
      return { at: now + end.waitMinutes * MINUTE_MS, why: end.kind };
    case "failed":
    case "done":
      break;
  }
  const isUnread =
    switches.play && unreadNumbers(remembered, save, now).length > 0;
  if (end.kind === "failed" && !isUnread) {
    return { at: now + end.waitMinutes * MINUTE_MS, why: end.kind };
  }
  const look: NextRun = { at: now + LONGEST_WAIT_MS, why: "look" };
  const reset = resetAt(save);
  if (
    reset === null ||
    shutReason(save) !== null ||
    !(switches.play || switches.buy)
  ) {
    return look;
  }
  if (reset <= now || areTriesOld(save, remembered, now)) {
    return { at: now + NEW_DAY_WAIT_MS, why: "oldTries" };
  }
  if (isUnread) {
    return { at: reset, why: "unread" };
  }
  return reset <= look.at ? { at: reset, why: "reset" } : look;
};
