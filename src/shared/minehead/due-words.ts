// The words for what is due in Minehead and why (#571), for the page and
// Minehead Auto's log.
import type { DueWords } from "../research/due-words";
import { NO_TRIP_TEXT } from "../research/trip";
import {
  type DueReason,
  type MineheadJob,
  type NotDueReason,
  type StaysPut,
  type UnknownReason,
  UNREAD_RUNS,
  type Verdict,
  type Verdicts,
} from "./due";
import { OPPONENTS } from "./tables";

const tries = (n: number): string => `${n} daily ${n === 1 ? "try" : "tries"}`;
const levels = (n: number): string => `${n} ${n === 1 ? "level" : "levels"}`;

const STAYS_PUT: Record<StaysPut, string> = {
  "teleport-bane": NO_TRIP_TEXT["teleport-bane"],
  "in-form": NO_TRIP_TEXT["in-form"],
  "world-closed": "World 7 is not open to the active character",
};

const PLAIN: Record<
  Exclude<NotDueReason["kind"], "staysPut" | "unread"> | UnknownReason["kind"],
  string
> = {
  off: "you do this",
  noGame: "no unfinished game is known",
  playersGame:
    "an unfinished game stands that the app did not begin: it is yours",
  notOpen: "Minehead is not open yet",
  allBeaten: `all ${OPPONENTS.length} Opponents are beaten`,
  noTry: "no daily try is left before the daily reset",
  oldTries:
    "the daily reset has passed, and the Save does not show the new daily tries yet",
  buyingStopped:
    "buying is stopped, because the Hits of a game did not fit the rules",
  savingUp: "the plan saves up",
  nothingToBuy: "the plan names nothing to buy",
  waitsForTries:
    "a Minehead upgrade does nothing until the next game, so the buy waits for the next daily tries",
  boughtToday: "today's buying is done",
  openUnknown: "the Save does not say whether Minehead is open",
  beatenUnknown: "the Save does not say how many Opponents are beaten",
  whereUnknown: "the Save does not say where the active character is",
  triesUnknown: "the Save does not say how many daily tries are left",
  planning: "it waits for the plan",
  noPlan: "there is no plan",
};

const dueText = (why: DueReason): string => {
  switch (why.kind) {
    case "unfinished":
      return "an unfinished game stands, and no other Script can work until it is over";
    case "tries":
      return `${tries(why.count)} left, lost at the daily reset if not played`;
    case "buys":
      return `the Mine Currency pays for ${levels(why.count)}${why.before === null ? "" : ", which count in today's games when bought first"}`;
  }
};

const otherText = (why: NotDueReason | UnknownReason): string => {
  switch (why.kind) {
    case "staysPut":
      return STAYS_PUT[why.why];
    case "unread":
      return `${why.numbers.join(", ")} could not be read in the game in ${UNREAD_RUNS} Runs in a row. Play today's tries by hand`;
    default:
      return PLAIN[why.kind];
  }
};

export const dueWords = ({ due, why }: Verdict): DueWords =>
  due
    ? { state: "due", why: dueText(why) }
    : { state: due === null ? "not known" : "not due", why: otherText(why) };

const todo = (why: DueReason): string => {
  switch (why.kind) {
    case "unfinished":
      return "finish the unfinished game";
    case "tries":
      return `play ${tries(why.count)}`;
    case "buys":
      return `buy ${levels(why.count)}`;
  }
};

const ORDER: readonly MineheadJob[] = ["finish", "buy", "play"];

/** All of it in one line. With nothing due it gives the reason of the first job
 *  that is not the player's. */
export const dueLine = (verdicts: Verdicts): string => {
  const now = ORDER.flatMap((job) => {
    const { due, why } = verdicts[job];
    return due ? [todo(why)] : [];
  });
  if (now.length > 0) {
    return `Due now: ${now.join(", then ")}`;
  }
  const { play, buy } = verdicts;
  const main = play.due === false && play.why.kind === "off" ? buy : play;
  const { state, why } = dueWords(main);
  return state === "not known"
    ? `What is due is not known: ${why}`
    : `Nothing is due now: ${why}`;
};
