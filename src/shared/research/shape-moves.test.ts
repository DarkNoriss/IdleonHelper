import { describe, expect, it } from "bun:test";
import type { GridShape, GridSquare } from "@/types/research";
import { findMoves, plannedOwners, type ShapeMove } from "./shape-moves";
import { playSteps, touchedSquares } from "./shapes";
import { KNOWN, rate, RESEARCH } from "./testing/known-account";

const DIAMOND = 0;
const CIRCLE = 1;
const MICROSQUARE = 2;
const HEXAGON = 3;
const RECTANGLE = 4;

const FROM = RESEARCH.shapes.slice(0, 4);
const at = (x: number, y: number, angle = 0): GridShape => ({ x, y, angle });
const scoreOf = (squares: readonly GridSquare[]) => rate({ ...KNOWN, squares });

const withOwners = (owners: Record<number, number | null>): GridSquare[] =>
  KNOWN.squares.map((square, i) =>
    i in owners ? { ...square, shape: owners[i]! } : square
  );

/** The owners after the moves, with and without a pass of the game at the old
 *  place between the press and the drag. */
const played = (
  squares: readonly GridSquare[],
  shapes: readonly GridShape[],
  moves: readonly ShapeMove[]
) =>
  [0, 1].map(
    (passesBefore) =>
      playSteps(
        { squares, shapes },
        moves.flatMap(({ shape, to }) => [
          { shape, passes: passesBefore },
          { shape, to, passes: 1 },
          { shape, passes: 3 },
        ])
      ).squares
  );

describe("The planned owner of a shared Grid square", () => {
  const shared = [at(320, 90), at(310, 90)];
  const ownerOf = (squares: readonly GridSquare[], shapes: GridShape[]) =>
    plannedOwners(squares, shapes).get(71);

  it("is the shape with the larger bonus", () => {
    // The diamond gives 25%, the circle 15%.
    expect(ownerOf(withOwners({ 71: CIRCLE }), shared)).toEqual([DIAMOND]);
  });

  it("is the present one when the bonuses are equal", () => {
    // The hexagon and the rectangle give 20% each.
    const shapes = [
      at(20, 40),
      at(20, 40),
      at(20, 40),
      at(308, 90),
      at(300, 90),
    ];
    for (const shape of [HEXAGON, RECTANGLE]) {
      expect(ownerOf(withOwners({ 71: shape }), shapes)).toEqual([shape]);
    }
    expect(ownerOf(withOwners({ 71: null }), shapes)).toEqual([
      HEXAGON,
      RECTANGLE,
    ]);
  });
});

describe("The moves to a layout", () => {
  it("are none when every shape lies there and owns its squares", () => {
    expect(
      findMoves({ squares: KNOWN.squares, from: FROM, to: FROM }, scoreOf)
    ).toMatchObject({ moves: [], asPlanned: true, shortest: true });
  });

  it("win back the squares a weaker shape took, the least one lifted (#365)", () => {
    // The hexagon away and back lost 70 and 89 to the circle.
    const squares = withOwners({ 70: CIRCLE, 89: CIRCLE });
    expect(Math.round(scoreOf(squares))).toBe(13_095_199);
    const found = findMoves({ squares, from: FROM, to: FROM }, scoreOf);
    expect(found).toMatchObject({ asPlanned: true, shortest: true });
    expect(found.moves.map(({ shape }) => shape)).not.toContain(MICROSQUARE);
    expect(found.moves.length).toBeGreaterThan(1);
    for (const after of played(squares, FROM, found.moves)) {
      expect(Math.round(scoreOf(after))).toBe(13_305_367);
    }
  });

  it("only press a shape whose squares have no owner yet", () => {
    const squares = withOwners({ 93: null, 94: null });
    const { x, y } = FROM[MICROSQUARE]!;
    expect(findMoves({ squares, from: FROM, to: FROM }, scoreOf).moves).toEqual(
      [{ shape: MICROSQUARE, kind: "press", to: { x, y } }]
    );
  });

  /** The diamond and the hexagon change sides, so one must wait. */
  const to = FROM.map((place, shape) =>
    shape === HEXAGON ? at(330, 90) : shape === DIAMOND ? at(316, 150) : place
  );

  it("end with the planned owners by both readings of a drag", () => {
    const found = findMoves(
      { squares: KNOWN.squares, from: FROM, to },
      scoreOf
    );
    expect(found.asPlanned).toBe(true);
    const owners = plannedOwners(KNOWN.squares, to);
    for (const after of played(KNOWN.squares, FROM, found.moves)) {
      for (const [square, may] of owners) {
        expect(may).toContain(after[square]!.shape);
      }
    }
  });

  it("are still planned, but perhaps not the fewest, at the limit", () => {
    const task = { squares: KNOWN.squares, from: FROM, to };
    const best = findMoves(task, scoreOf);
    const stopped = findMoves(task, scoreOf, 0);
    expect(best.shortest).toBe(true);
    expect(stopped).toMatchObject({ asPlanned: true, shortest: false });
    expect(stopped.moves.length).toBeGreaterThanOrEqual(best.moves.length);
  });

  it("let a lifted shape wait inside the grid on no Grid square", () => {
    const squares = withOwners({ 70: CIRCLE, 89: CIRCLE });
    const { moves } = findMoves({ squares, from: FROM, to: FROM }, scoreOf, 0);
    const waits = moves.filter(({ kind }) => kind === "aside");
    expect(waits.length).toBeGreaterThan(0);
    for (const { shape, to: place } of waits) {
      expect(touchedSquares(shape, { ...place, angle: 0 })).toEqual([]);
      expect(place.x).toBeGreaterThanOrEqual(10);
      expect(place.y).toBeGreaterThanOrEqual(20);
    }
  });

  it("give what the best order ends with when none gives the planned owners", () => {
    // The rectangle hides the circle here. The rectangle should own what both
    // touch, but gets it only while the circle is away, and the circle cannot
    // be pressed there to come back.
    const away = at(20, 40);
    const from = [away, FROM[CIRCLE]!, away, away, away];
    const over = at(240, 85);
    const squares = KNOWN.squares.map((square, i) => ({
      ...square,
      shape: touchedSquares(CIRCLE, FROM[CIRCLE]!).includes(i) ? CIRCLE : null,
    }));
    const hidden = from.with(RECTANGLE, over);
    const found = findMoves({ squares, from, to: hidden }, scoreOf);
    expect(found).toMatchObject({ asPlanned: false, shortest: true });
    expect(found.moves).toEqual([
      { shape: RECTANGLE, kind: "place", to: { x: 240, y: 85 } },
    ]);
    expect(found.squares[70]!.shape).toBe(CIRCLE);
    const ends = played(squares, from, found.moves).map(scoreOf);
    expect(scoreOf(found.squares)).toBe(Math.min(...ends));
    expect(scoreOf(found.squares)).toBeGreaterThan(scoreOf(squares));
  });
});
