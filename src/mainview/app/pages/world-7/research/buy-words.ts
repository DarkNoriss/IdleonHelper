// The Research page's words for the buys row (#412).
import type { Buy, PassedOver } from "@/shared/research/buy-plan";
import { SQUARES } from "@/shared/research/tables";
import type { SquareCondition } from "@/types/research";
import type { ResearchGlance, SquareGlance } from "./glance";
import type { BuyAnswer } from "./plan-job";
import type { LensPlanState } from "./use-lens-plan";
import { count, percentText, squareAt } from "./words";

/** Buys in a row of one square, as one line of the list. */
export type BuyLine = {
  square: number;
  /** Its places in the list, from 1. */
  first: number;
  last: number;
  from: number;
  to: number;
  why: string;
  gain: string;
};

const REASONS: Record<Buy["why"], string> = {
  measures: "measures the Additive part, on which every later gain rests",
  opensMinehead: "opens Minehead, which gives a Lens later",
  exp: "EXP square",
  opener: "opens something, or its bonus grows every day",
  timeAway: "more Research while the game is closed",
  minigame: "World 7 minigame that pays back into Research",
  rest: "its turn in the Buy order",
};

const gainText = (gains: readonly (number | null)[]): string => {
  const known = gains.filter((gain) => gain !== null);
  if (known.length === 0) {
    return "no EXP";
  }
  const mean = known.reduce((sum, gain) => sum + gain, 0) / known.length;
  return mean < 0.0005
    ? "under 0.1% EXP a point"
    : `${percentText(mean)} EXP a point`;
};

export const buyLines = (buys: readonly Buy[]): BuyLine[] => {
  const runs: { first: number; buys: Buy[] }[] = [];
  buys.forEach((buy, i) => {
    const run = runs.at(-1);
    const before = run?.buys[0];
    if (
      before?.square === buy.square &&
      before.wayTo === buy.wayTo &&
      before.why === buy.why
    ) {
      run?.buys.push(buy);
    } else {
      runs.push({ first: i + 1, buys: [buy] });
    }
  });
  return runs.map(({ first, buys: run }) => {
    const { square, level, why, wayTo } = run[0] as Buy;
    return {
      square,
      first,
      last: first + run.length - 1,
      from: level - 1,
      to: level + run.length - 1,
      why: wayTo === null ? REASONS[why] : `the way to ${squareAt(wayTo)}`,
      gain: gainText(run.map(({ gain }) => gain)),
    };
  });
};

export const numbersText = ({ first, last }: BuyLine): string =>
  first === last ? `${first}` : `${first}–${last}`;

const CONDITIONS: Record<SquareCondition, string> = {
  firstCrown: "a first crown of the Rat King",
  loreBoss7: "Lore Boss 7 beaten in Spelunking",
  boat400: "a Sailing boat at level 400",
  button: "a press of the World 7 Button",
  cookingMastery: "Cooking Mastery, from Rift 61 or companion 87",
};

const squareName = (index: number): string =>
  `${squareAt(index)} ${SQUARES.get(index)?.name ?? "(a name this app does not know)"}`;

export const passedOverText = ({
  square,
  condition,
  known,
}: PassedOver): string =>
  `${squareName(square)} is passed over: it does nothing without ${CONDITIONS[condition]}${known ? "" : ", and the Save does not say whether you have it"}`;

export const unknownText = (square: number): string =>
  `${squareName(square)} is not in the Buy order, so it is not bought`;

export const pointsText = ({
  pointsLeft,
  countedAsZero,
}: ResearchGlance): string => {
  if (pointsLeft === null) {
    return "Research Points left: not known";
  }
  if (countedAsZero.length === 0) {
    return `${count(pointsLeft, "Research Point")} left by the formula`;
  }
  return pointsLeft > 0
    ? `at least ${count(pointsLeft, "Research Point")} left by the formula`
    : "Research Points left: not known while bonuses count as 0";
};

export const takers = ({ squares }: ResearchGlance): SquareGlance[] =>
  squares.filter(({ takesPoint }) => takesPoint);

/** The game sells no square before the player's first Lens is placed. */
const firstLensToPlace = ({ observations, squares }: ResearchGlance) =>
  observations.every(({ lenses }) => lenses.length === 0) &&
  squares.every(({ level }) => level === 0);

const NOTHING: Record<"noPoint" | "idle" | "full", string> = {
  noPoint: "No Research Point to spend",
  idle: "Nothing to buy: what is left does nothing yet",
  full: "Nothing left to buy",
};

const answerText = ({ buys, points, passedOver }: BuyAnswer): string => {
  if (buys.length === 0) {
    return NOTHING[
      points === 0 ? "noPoint" : passedOver.length > 0 ? "idle" : "full"
    ];
  }
  const ends = new Map(buys.map(({ square, level }) => [square, level]));
  const list = [...ends]
    .map(([square, level]) => `${squareAt(square)} to ${level}`)
    .join(", ");
  return `${points === null ? "Next" : "Buy"} ${count(buys.length, "level")}: ${list}`;
};

/** The row's own lines. */
export const buyRowText = (
  glance: ResearchGlance,
  plan: LensPlanState
): { now: string; more: string } => ({
  now:
    plan.kind === "ready"
      ? answerText(plan.answer.buys)
      : `${count(takers(glance).length, "Grid square takes", "Grid squares take")} another level`,
  more: [
    plan.kind === "planning" ? "planning…" : "",
    pointsText(glance),
    firstLensToPlace(glance)
      ? "the game sells none before the first Lens is placed"
      : "",
  ]
    .filter((part) => part !== "")
    .join(" · "),
});
