// The words for what is due and why (#419), for the page and Research Auto's
// log.
import type {
  DueReason,
  News,
  NotDueReason,
  UnknownReason,
  Verdict,
} from "./due";
import { OBSERVATIONS } from "./tables";

const count = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

const names = (observations: readonly number[]): string =>
  observations.map((o) => OBSERVATIONS[o]?.name).join(", ");

const NEWS: Record<News, string> = {
  level: "a new Research level",
  square: "a new Grid square level",
  lens: "a new Lens",
  looseLens: "a Lens on no Observation",
  shape: "a new Grid shape",
  observation: "a new Observation found",
};

const sinceText = (
  since: Extract<DueReason, { kind: "moves" }>["since"]
): string =>
  since === "first"
    ? "Research Auto has not planned yet"
    : since === "day"
      ? "the last plan is 24 hours old"
      : `the Save shows ${since.map((news) => NEWS[news]).join(", ")}`;

const dueText = (why: DueReason): string => {
  switch (why.kind) {
    case "trip":
      return `${count(why.rolls, "Observation roll")} left, and the way is open to ${names(why.observations)}`;
    case "buys":
      return "a Research Point is left, and a Grid square can be bought";
    case "pointsOnScreen":
      return "only the Research screen says whether a Research Point is left: some come from bonuses the app does not read";
    case "firstLens":
      return "the first Lens is yours once the Research screen was opened";
    case "moves":
      return `${sinceText(why.since)}, and the plan has a move worth making`;
  }
};

type Plain = Exclude<
  NotDueReason | UnknownReason,
  { observations: number[] } | { until: number }
>["kind"];

const PLAIN: Record<Plain, string> = {
  off: "you do this",
  formulaOff:
    "the rate on screen is more than 1% off the formula, so nothing is moved until Research Auto is started again",
  levelZero: "the active character is at Research level 0",
  allFound: "every open Observation is found",
  noRoll: "no Observation roll is left before the daily reset",
  noLensPlaced: "the game sells none before the first Lens is placed",
  noPoint: "no Research Point is left",
  idleSquares: "no Grid square left is known to do something yet",
  allBought: "every Grid square is bought",
  nothingFound: "no Observation found is open, so nothing can earn yet",
  noShape: "there is no Grid shape yet: the first normally comes at level 20",
  noMove: "no move is worth making now",
  levelUnknown: "the Save does not say the active character's Research level",
  rollsUnknown: "the Save does not say how many Observation rolls are left",
  planning: "it waits for the plan",
  noPlan: "there is no plan",
};

const timeText = (at: number): string =>
  new Date(at).toLocaleString("en-GB", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const otherText = (why: NotDueReason | UnknownReason): string => {
  switch (why.kind) {
    case "noWay":
      return `no trip goes to the map of ${names(why.observations)}`;
    case "outOfView":
      return `the sparkles of ${names(why.observations)} did not come into view: it tries again after the daily reset`;
    case "planned":
      return `planned ${timeText(why.at)}, and again ${timeText(why.until)} or when the Save shows something new`;
    case "settled":
      return `${why.found === "nothing" ? "the last Run found nothing to do" : "the screen did not agree with the Save"}: it waits for a change in the Save, until ${timeText(why.until)} at the latest`;
    case "wayUnknown":
      return `${count(why.rolls, "Observation roll")} left, but the app does not read yet whether the way is open to ${names(why.observations)}`;
    default:
      return PLAIN[why.kind];
  }
};

export type DueWords = { state: "due" | "not due" | "not known"; why: string };

export const dueWords = ({ due, why }: Verdict): DueWords =>
  due
    ? { state: "due", why: dueText(why) }
    : { state: due === null ? "not known" : "not due", why: otherText(why) };
