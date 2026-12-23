/**
 * Which Grid shape owns a Grid square: the game's own rule, on plain data.
 *
 * @see docs/game-data/research.md
 */
import type { GridShape, GridSquare } from "@/types/research";
import { isSquareOpen } from "./rules";
import { COLUMNS, type Point, SHAPES, SQUARES } from "./tables";

/** The four points of a Grid square the game tests, in its order: top left,
 *  top right, bottom left, bottom right. */
const pointsOf = (square: number): Point[] => {
  const x = 18 + 30 * (square % COLUMNS);
  const y = 27 + 30 * Math.floor(square / COLUMNS);
  return [
    { x, y },
    { x: x + 21, y },
    { x, y: y + 21 },
    { x: x + 21, y: y + 21 },
  ];
};

/** The game's own rounding of a degree: a corner is rounded to a whole
 *  number, so the last digits can count. */
const DEGREE = 0.01745329251994278;

/** The corners of a Grid shape where it lies on the grid. */
const cornersAt = (shape: number, place: GridShape): Point[] => {
  const info = SHAPES[shape];
  if (!info) {
    return [];
  }
  const middle = { x: info.width / 2, y: info.height / 2 };
  const cos = Math.cos(DEGREE * place.angle);
  const sin = Math.sin(DEGREE * place.angle);
  return info.outline.map((corner) => {
    const x = corner.x - middle.x;
    const y = corner.y - middle.y;
    return {
      x: Math.round(middle.x + place.x + x * cos - y * sin),
      y: Math.round(middle.y + place.y + x * sin + y * cos),
    };
  });
};

const isInside = (point: Point, corners: readonly Point[]): boolean => {
  let inside = false;
  corners.forEach((a, i) => {
    const b = corners.at(i - 1)!;
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < (b.x - a.x) * ((point.y - a.y) / (b.y - a.y)) + a.x
    ) {
      inside = !inside;
    }
  });
  return inside;
};

/** Whether a shape with these corners touches a Grid square: one of the
 *  four points is inside. */
const touches = (corners: readonly Point[], square: number): boolean =>
  pointsOf(square).some((point) => isInside(point, corners));

/** The Grid squares in use that a Grid shape touches at a place. */
export const touchedSquares = (shape: number, place: GridShape): number[] => {
  const corners = cornersAt(shape, place);
  return [...SQUARES.keys()].filter((square) => touches(corners, square));
};

/** The Research grid as the game has it in memory. */
export type ShapeGrid = {
  readonly squares: readonly GridSquare[];
  /** Where the owned Grid shapes lie, by number. The Save has 20 places
   *  whatever the player owns: leave the rest out. */
  readonly shapes: readonly GridShape[];
  /** Squares a Grid shape left that the game offers to every shape once
   *  more. The Save does not have them. Left out: none. */
  readonly offeredAgain?: ReadonlySet<number>;
};

/** The press on a Grid shape, or its drag, and the passes the game makes
 *  over the squares with the shape there. */
export type ShapeStep = {
  shape: number;
  /** Left out: the shape is pressed where it lies. */
  to?: Point;
  passes: number;
};

/**
 * One pass of the game over the squares, with `selected` the Grid shape
 * pressed last. It looks only at open squares that have no shape or the
 * selected one. The selected shape takes what it touches. A square it left
 * is offered to every shape: in this pass by the bottom right point, in the
 * next one that looks at it by all four, where the last point touched
 * decides. The highest number wins a point.
 */
const playPass = (grid: ShapeGrid, selected: number): ShapeGrid => {
  const corners = grid.shapes.map((place, shape) => cornersAt(shape, place));
  const highestAt = (point: Point): number =>
    corners.findLastIndex((outline) => isInside(point, outline));
  const offeredAgain = new Set(grid.offeredAgain);

  /** The new owner; also keeps `offeredAgain` up to date. */
  const settleOwner = (index: number, owner: number | null): number | null => {
    const points = pointsOf(index);
    if (offeredAgain.delete(index)) {
      return points.map(highestAt).findLast((shape) => shape >= 0) ?? owner;
    }
    if (touches(corners[selected] ?? [], index)) {
      return selected;
    }
    if (owner === null) {
      return null;
    }
    offeredAgain.add(index);
    const next = highestAt(points.at(-1)!);
    return next >= 0 ? next : null;
  };

  const squares = grid.squares.map((square, index) =>
    (square.shape === null || square.shape === selected) &&
    isSquareOpen(grid.squares, index)
      ? { ...square, shape: settleOwner(index, square.shape) }
      : square
  );
  return { ...grid, squares, offeredAgain };
};

/** The grid after some presses and drags of Grid shapes, one after the
 *  other: which shape owns each square then. */
export const playSteps = (
  start: ShapeGrid,
  steps: readonly ShapeStep[]
): ShapeGrid => {
  let grid = start;
  for (const { shape, to, passes } of steps) {
    if (to) {
      const shapes = grid.shapes.map((place, i) =>
        i === shape ? { ...place, x: to.x, y: to.y } : place
      );
      grid = { ...grid, shapes };
    }
    for (let pass = 0; pass < passes; pass++) {
      grid = playPass(grid, shape);
    }
  }
  return grid;
};
