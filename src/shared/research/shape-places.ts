/**
 * Every place a Grid shape can be dragged to without turning it, by the Grid
 * squares it touches there (#414).
 */
import { SHAPE_LIMITS, touchedSquares } from "./shapes";
import { type Point, SHAPES } from "./tables";

/** Pixels between two places looked at. */
const STEP = 2;

export type TouchSet = {
  /** The Grid squares in use that it touches. */
  readonly squares: readonly number[];
  readonly places: readonly Point[];
};

const known = new Map<string, readonly TouchSet[]>();

/**
 * The places of one Grid shape at an angle, those with the same squares
 * together. It depends on nothing else, so the thread that asks keeps it: a
 * shape takes about 0.1 s the first time.
 */
export const touchSets = (
  shape: number,
  angle: number
): readonly TouchSet[] => {
  const key = `${shape} ${angle}`;
  const before = known.get(key);
  if (before) {
    return before;
  }
  const { width, height } = SHAPES[shape] ?? { width: 0, height: 0 };
  const sets = new Map<string, { squares: number[]; places: Point[] }>();
  const { left, top, right, bottom } = SHAPE_LIMITS;
  for (let x = left; x + width <= right; x += STEP) {
    for (let y = top; y + height <= bottom; y += STEP) {
      const squares = touchedSquares(shape, { x, y, angle });
      const name = squares.join();
      const set = sets.get(name);
      if (set) {
        set.places.push({ x, y });
      } else {
        sets.set(name, { squares, places: [{ x, y }] });
      }
    }
  }
  const found = [...sets.values()];
  known.set(key, found);
  return found;
};

export const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);
