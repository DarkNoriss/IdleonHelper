// The Research page's words for the Grid shape plan (#414).
import type { LayoutAnswer } from "@/shared/research/plan";
import { percentOf, type ShapeMove } from "@/shared/research/shape-moves";
import type { ResearchGlance, SquareGlance } from "./glance";
import { gainText } from "./lens-words";
import type { LensPlanState } from "./use-lens-plan";
import { bonusName, count, squareAt } from "./words";

type ShapeAnswer = LayoutAnswer["shapes"];

/** What a plan changes of one Grid square's boost, in percent points. */
export type BoostChange = {
  square: SquareGlance;
  before: number;
  after: number;
};

/** The Grid squares whose boost a plan changes. One nobody bought has no
 *  bonus to boost. */
export const boostChanges = (
  squares: readonly SquareGlance[],
  plan: ShapeAnswer
): BoostChange[] =>
  squares.flatMap((square) => {
    const shape = plan.squares[square.index]?.shape ?? null;
    const [before, after] = [percentOf(square.shape), percentOf(shape)];
    return square.level === 0 || before === after
      ? []
      : [{ square, before, after }];
  });

export const shapeText = ({ shapes }: ResearchGlance): string => {
  const total = (key: "squares" | "expSquares") =>
    shapes.reduce((sum, shape) => sum + shape[key], 0);
  return shapes.length === 0
    ? "No Grid shape yet"
    : `${count(shapes.length, "Grid shape")} on ${count(total("squares"), "Grid square")}, ${count(total("expSquares"), "EXP square")} among them`;
};

/** A shape plan can gain less than 1%: that gets two decimals. */
const decimals = (gain: number | null): number =>
  gain !== null && Math.abs(gain) < 0.01 ? 2 : 1;

/** The row's own lines, or null while there is no plan to speak of. */
export const shapePlanText = (
  { shapes }: ResearchGlance,
  plan: LensPlanState
): { now: string; more: string } | null => {
  if (plan.kind !== "ready" || shapes.length === 0) {
    return null;
  }
  const { additiveMeasured, shapes: planned } = plan.answer;
  const { moves, atOnce, in7Days, missing } = planned;
  if (moves.length === 0) {
    return {
      now: "Every Grid shape stays",
      more: `no other layout earns 0.1% more over 7 days${missing.length > 0 ? `, with ${count(missing.length, "bonus", "bonuses")} counted as 0` : ""}`,
    };
  }
  const touched = new Set(moves.map(({ shape }) => shape)).size;
  return {
    now: `Move ${touched} of ${count(shapes.length, "Grid shape")}, in ${count(moves.length, "step")}`,
    more: `at once ${gainText(atOnce, missing.length > 0, decimals(atOnce))} · over 7 days ${gainText(in7Days, !additiveMeasured || missing.length > 0, decimals(in7Days))}, if left alone`,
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
  changes: readonly BoostChange[],
  additiveMeasured: boolean
): { warn: boolean; text: string }[] => {
  const { moves, asPlanned, proven, shortest, missing } = plan;
  const lost = changes.filter(({ before, after }) => after < before);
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
    moving && !additiveMeasured,
    "Over the 7 days it is an estimate: the Additive part of the Research multiplier is not measured yet."
  );
  note(
    missing.length > 0,
    `${count(missing.length, "bonus counts", "bonuses count")} as 0, so a Grid square that needs one may look worth less than it is: ${missing.map(bonusName).join(", ")}.`
  );
  return notes;
};
