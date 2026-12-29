// The words for what there is to do and why (#419), for the page.
import type { DueReason, NotDueReason, UnknownReason, Verdict } from "./due";
import { OBSERVATIONS } from "./tables";

const count = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

const names = (observations: readonly number[]): string =>
  observations.map((o) => OBSERVATIONS[o]?.name).join(", ");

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
      return "the plan has a move worth making";
  }
};

type Plain = Exclude<
  NotDueReason | UnknownReason,
  { observations: number[] }
>["kind"];

const PLAIN: Record<Plain, string> = {
  levelZero: "the Research level is 0",
  allFound: "every open Observation is found",
  noRoll: "no Observation roll is left before the daily reset",
  noLensPlaced: "the game sells none before the first Lens is placed",
  noPoint: "no Research Point is left",
  idleSquares: "no Grid square left is known to do something yet",
  allBought: "every Grid square is bought",
  nothingFound: "no Observation found is open, so nothing can earn yet",
  noShape: "there is no Grid shape yet: the first normally comes at level 20",
  noMove: "no move is worth making now",
  levelUnknown:
    "the Save does not say which character is active, or the Research level",
  rollsUnknown: "the Save does not say how many Observation rolls are left",
  keptSave:
    "the Save is one kept from before, so how many Observation rolls are left today is not known until a new one comes",
  planning: "it waits for the plan",
  noPlan: "there is no plan",
};

const otherText = (why: NotDueReason | UnknownReason): string => {
  switch (why.kind) {
    case "noWay":
      return `no trip goes to the map of ${names(why.observations)}`;
    case "outOfView":
      return `a trip today could not get to ${names(why.observations)}, see the sparkles or roll there`;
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
