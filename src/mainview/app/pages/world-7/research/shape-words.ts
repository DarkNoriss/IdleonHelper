// The Research page's words for the Grid shape plan (#414).
import type { ShapeMove } from "@/shared/research/shape-moves";
import { SHAPES } from "@/shared/research/tables";
import type { ResearchGlance, SquareGlance } from "./glance";
import type { LensAnswer } from "./plan-job";
import type { LensPlanState } from "./use-lens-plan";
import { bonusName, count, percentText, squareAt } from "./words";

type ShapeAnswer = LensAnswer["shapes"];

const boostOf = (shape: number | null): number =>
  shape === null ? 0 : (SHAPES[shape]?.percent ?? 0);

/** What a plan changes of one Grid square's boost, in percent points. */
export type BoostChange = {
  square: SquareGlance;
  /** The Grid shape that raises it afterwards. */
  shape: number | null;
  before: number;
  after: number;
};

/** The Grid squares whose boost a plan changes. */
export const boostChanges = (
  squares: readonly SquareGlance[],
  plan: ShapeAnswer
): BoostChange[] =>
  squares.flatMap((square) => {
    const shape = plan.squares[square.index]?.shape ?? null;
    const [before, after] = [boostOf(square.shape), boostOf(shape)];
    return before === after ? [] : [{ square, shape, before, after }];
  });

export const shapeText = ({ shapes }: ResearchGlance): string => {
  const total = (key: "squares" | "expSquares") =>
    shapes.reduce((sum, shape) => sum + shape[key], 0);
  return shapes.length === 0
    ? "No Grid shape yet"
    : `${count(shapes.length, "Grid shape")} on ${count(total("squares"), "Grid square")}, ${count(total("expSquares"), "EXP square")} among them`;
};

/** A shape plan can gain less than 1%, so small gains get two decimals. */
const gainText = (gain: number | null, estimate: boolean): string =>
  gain === null
    ? "from nothing"
    : `${percentText(gain, Math.abs(gain) < 0.01 ? 2 : 1)} EXP${estimate ? " (estimate)" : ""}`;

/** The row's own lines, or null while there is no plan to speak of. */
export const shapePlanText = (
  { shapes }: ResearchGlance,
  plan: LensPlanState
): { now: string; more: string } | null => {
  if (plan.kind !== "ready" || shapes.length === 0) {
    return null;
  }
  const { moves, atOnce, in30Days, missing } = plan.answer.shapes;
  if (moves.length === 0) {
    return {
      now: "Every Grid shape stays",
      more: `no other layout is worth 0.1% more${missing.length > 0 ? `, with ${count(missing.length, "bonus", "bonuses")} counted as 0` : ""}`,
    };
  }
  const touched = new Set(moves.map(({ shape }) => shape)).size;
  return {
    now: `Move ${touched} of ${count(shapes.length, "Grid shape")}, in ${count(moves.length, "step")}`,
    more: `at once ${gainText(atOnce, missing.length > 0)} · in 30 days ${gainText(in30Days, true)}`,
  };
};

export const moveText = ({ kind, to }: ShapeMove): string =>
  kind === "press"
    ? "press it where it lies"
    : `drag it ${kind === "aside" ? "out of the way, " : ""}to ${to.x}, ${to.y} and press it there`;

const lossText = ({ square, before, after }: BoostChange): string =>
  `${squareAt(square.index)} ${square.name} (+${before}% ${after === 0 ? "gone" : `falls to +${after}%`})`;

/** What the player should know about the plan, one sentence each. */
export const shapeNotes = (
  plan: ShapeAnswer,
  changes: readonly BoostChange[]
): { warn: boolean; text: string }[] => {
  const { moves, asPlanned, proven, shortest, missing } = plan;
  // A square nobody bought has no bonus to lose.
  const lost = changes.filter(
    ({ square, before, after }) => square.level > 0 && after < before
  );
  const list = (isExp: boolean): string =>
    lost
      .filter(({ square }) => square.isExp === isExp)
      .map(lossText)
      .join(", ");
  const [exp, other] = [list(true), list(false)];
  const notes: { warn: boolean; text: string }[] = [];
  const note = (applies: boolean, text: string, warn = false) => {
    if (applies) {
      notes.push({ warn, text });
    }
  };
  const moving = moves.length > 0;
  note(
    moving && other !== "",
    `Non-EXP squares that lose a boost: ${other}. EXP goes first.`
  );
  note(
    exp !== "",
    `EXP squares that lose one, already counted in the gain: ${exp}.`
  );
  note(
    moving,
    "The order matters: the first Grid shape on a shared Grid square keeps it. It is not known whether the game also counts a shape at its old place when it is pressed for a drag, so these steps are chosen for both cases."
  );
  note(
    !asPlanned,
    "No order found gives every shared Grid square to the shape with the larger bonus. The gain is what the best one ends with.",
    true
  );
  note(
    !proven,
    "Not proven best: the search stopped at its limit, and this is the best layout it found.",
    true
  );
  note(
    moving && !shortest,
    "Fewer steps may do: the search for them stopped at its limit.",
    true
  );
  note(
    moving,
    "Over 30 days it is an estimate: the Additive part of the Research multiplier is not measured yet."
  );
  note(
    missing.length > 0,
    `${count(missing.length, "bonus counts", "bonuses count")} as 0, so a Grid square that needs one may look worth less than it is: ${missing.map(bonusName).join(", ")}.`
  );
  return notes;
};
