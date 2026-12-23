// Plays the moves of the Grid shapes on the open Research screen and checks
// each (#388, #415): "Located at" tells where the shape lies, the total rate
// which squares it has. The game can lose a drag, or its end (#292), and draws
// late when it is busy, so every wait goes by the clock.

import { agrees, MOST_DIGITS } from "../../../../shared/research/lens-job";
import type {
  GridState,
  Owners,
  StatedMove,
} from "../../../../shared/research/shape-job";
import { samePlace } from "../../../../shared/research/shape-moves";
import { pressPoint } from "../../../../shared/research/shapes";
import { type Point, SHAPES } from "../../../../shared/research/tables";
import type { GridShape } from "../../../../types/research";
import type { Game } from "../../../game/game";
import type { AwayLog } from "./away";
import { readLine } from "./research-screen";
import { ADJUST_SHAPES, readShapePanel, type ShapePanel } from "./shape-screen";

export type ShapePlayerDeps = {
  game: Game;
  log: AwayLog;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
};

const POLL_MS = 150;
/** How long the screen may take to say what is expected. */
const SHOWS_MS = 2000;
const MODE_CLICKS = 3;
/** The first drag and two more from where it left the shape. */
const DRAGS = 3;
const PRESSES = 3;
/** Long enough for three passes of the game over the squares, at 60 frames a
 *  second. More than one press in ten needed twice: raise it (#399). */
export const SETTLE_MS = 500;
/** The title bar: the game's y is the Frame's less this. */
const TITLE_BAR = 32;

const onFrame = ({ x, y }: Point): Point => ({ x, y: y + TITLE_BAR });

export const shapeName = (shape: number): string =>
  SHAPES[shape]?.name ?? `Grid shape ${shape + 1}`;

const placeText = ({ x, y }: Point): string => `${x}, ${y}`;

export const moveText = ({ shape, kind, to }: StatedMove): string =>
  kind === "press"
    ? `${shapeName(shape)} pressed where it lies`
    : `${shapeName(shape)} ${kind === "aside" ? "out of the way, " : ""}to ${placeText(to)}`;

const digits = (value: number): string =>
  Math.round(value).toLocaleString("en-US");

/** The total rate: a number, "short" from 1e9 up, null when it does not
 *  read. */
export type Total = number | "short" | null;

const totalText = (total: Total): string =>
  total === null
    ? "no number"
    : total === "short"
      ? "1e9 or more"
      : digits(total);

export type MoveFailure = {
  ok: false;
  reason: string;
  /** What a Save may show should the move have worked all the same. */
  expected: { shapes: GridShape[]; owners: Owners[] };
  /** Every Frame since the move was byte-identical to the one before. */
  sameFrames: boolean;
};

export type MoveResult =
  | {
      ok: true;
      shapes: GridShape[];
      /** The states of the move that fit what was read, by number. */
      possible: number[];
      total: Total;
      /** Presses until the rate was right. */
      presses: number;
    }
  | MoveFailure;

export const createShapePlayer = (deps: ShapePlayerDeps) => {
  const { game, log, wait, now } = deps;

  /** Polls `read` until it is right, or its time is over; the last answer. */
  const until = async <T>(
    read: () => Promise<T>,
    isRight: (value: T) => boolean
  ): Promise<T> => {
    const end = now() + SHOWS_MS;
    for (;;) {
      const value = await read();
      if (isRight(value) || now() >= end) {
        return value;
      }
      await wait(POLL_MS);
    }
  };

  /** Turns the shapes mode on. Only then does a press on the grid select no
   *  Grid square, and without one UPGRADE is not there (game code). */
  const openShapes = async (): Promise<void> => {
    let panel = await readShapePanel(game);
    for (let clicks = 0; panel === null; clicks++) {
      if (clicks === MODE_CLICKS) {
        throw new Error(
          `ADJUST SHAPES did not open the shapes mode in ${MODE_CLICKS} clicks: nothing on the grid was pressed`
        );
      }
      await game.click(ADJUST_SHAPES);
      // Another click too soon would close it again.
      panel = await until(
        () => readShapePanel(game),
        (seen) => seen !== null
      );
    }
  };

  const readTotal = async (frames: Set<string | undefined>): Promise<Total> => {
    const { value, short, frame } = await readLine(game, "total");
    frames.add(frame);
    return value ?? (short ? "short" : null);
  };

  const play = async ({
    shapes: lying,
    move,
    before,
    rateOf,
  }: {
    shapes: readonly GridShape[];
    move: StatedMove;
    /** The states the move before left possible. */
    before: readonly number[];
    /** The predicted total rate; null while the Additive part is not known. */
    rateOf: (owners: Owners) => number | null;
  }): Promise<MoveResult> => {
    const { shape, to } = move;
    const { angle } = lying[shape]!;
    const placed = lying.map((place, i) =>
      i === shape ? { ...to, angle } : place
    );
    const states = move.states.flatMap((state: GridState, i) =>
      state.after.some((from) => before.includes(from))
        ? [{ i, state, rate: rateOf(state.owners) }]
        : []
    );
    const frames = new Set<string | undefined>();
    const fail = (reason: string): MoveFailure => ({
      ok: false,
      reason: `${moveText(move)}: ${reason}`,
      expected: {
        shapes: placed,
        owners: states.map(({ state }) => state.owners),
      },
      sameFrames: frames.size === 1 && !frames.has(undefined),
    });

    const isThere = (panel: ShapePanel | null, place: Point): boolean =>
      panel?.kind === "selected" &&
      (panel.shape ?? shape) === shape &&
      samePlace(panel, place);

    await readTotal(frames);

    // ── The drag ──────────────────────────────────────────────────────────
    let current = [...lying];
    if (move.kind !== "press") {
      for (let drags = 1; ; drags++) {
        const at = current[shape]!;
        const from = pressPoint(current, shape);
        if (from === null) {
          return fail(
            `a Grid shape with a higher number covers it at ${placeText(at)}`
          );
        }
        const end = { x: from.x + to.x - at.x, y: from.y + to.y - at.y };
        await game.drag(onFrame(from), onFrame(end), { instant: true });
        const panel = await until(
          () => readShapePanel(game),
          (seen) => isThere(seen, to)
        );
        if (panel === null) {
          return fail("the screen does not say where it lies");
        }
        frames.add(panel.kind === "selected" ? panel.frame : undefined);
        if (isThere(panel, to)) {
          if (panel.kind === "selected" && panel.angle !== turned(angle)) {
            return fail(
              `it lies at ${panel.angle}°, and the Save has ${turned(angle)}°`
            );
          }
          break;
        }
        // The panel stays with the shape pressed before when the press was
        // lost: that one lies where it is known to.
        const isLost =
          panel.kind === "none" ||
          samePlace(panel, at) ||
          current.some((place, i) => i !== shape && samePlace(place, panel));
        const where =
          panel.kind === "none"
            ? "no Grid shape selected"
            : `Located at ${placeText(panel)}`;
        if (
          !isLost &&
          panel.kind === "selected" &&
          panel.shape !== null &&
          panel.shape !== shape
        ) {
          return fail(
            `the drag took the ${shapeName(panel.shape)}, now at ${placeText(panel)}`
          );
        }
        if (drags === DRAGS) {
          return fail(
            `${DRAGS} drags did not bring it there: predicted ${placeText(to)}, read ${where}`
          );
        }
        log(
          "warn",
          `${moveText(move)}: the drag ${isLost ? "did nothing" : "fell short"} (predicted ${placeText(to)}, read ${where}): drag it on`
        );
        if (!isLost && panel.kind === "selected") {
          current = current.map((place, i) =>
            i === shape ? { x: panel.x, y: panel.y, angle } : place
          );
        }
      }
    }

    // ── The press that settles it ─────────────────────────────────────────
    const point = pressPoint(placed, shape);
    if (point === null) {
      return fail("a Grid shape with a higher number covers it there");
    }
    const isTold = states.every(
      ({ rate }) => rate !== null && rate < MOST_DIGITS
    );
    let last: Total | undefined;
    for (let presses = 1; presses <= PRESSES; presses++) {
      await game.click(onFrame(point), { holdTime: SETTLE_MS });
      const fits = (total: Total) =>
        typeof total === "number"
          ? states.filter(({ rate }) => rate !== null && agrees(total, rate))
          : [];
      const total = await until(
        () => readTotal(frames),
        (read) => (isTold ? fits(read).length > 0 : read !== null)
      );
      const panel = await until(
        () => readShapePanel(game),
        (seen) => isThere(seen, to)
      );
      if (!isThere(panel, to)) {
        return fail(
          `after the press the screen no longer has it at ${placeText(to)}`
        );
      }
      if (isTold) {
        const fitting = fits(total);
        if (fitting.length > 0) {
          return {
            ok: true,
            shapes: placed,
            possible: fitting.map(({ i }) => i),
            total,
            presses,
          };
        }
      } else if (total !== null && total === last) {
        // Nothing says what it should be: right once a press changes nothing.
        return {
          ok: true,
          shapes: placed,
          possible: states.map(({ i }) => i),
          total,
          presses: presses - 1,
        };
      }
      last = total;
      if (isTold && presses < PRESSES) {
        log(
          "warn",
          `${moveText(move)}: the total rate is not the predicted one (${ratesText()}, read ${totalText(total)}): press it again`
        );
      }
    }
    return fail(
      isTold
        ? `the total rate after ${PRESSES} presses: ${ratesText()}, read ${totalText(last ?? null)}`
        : `the total rate does not settle in ${PRESSES} presses: read ${totalText(last ?? null)}`
    );

    function ratesText(): string {
      const rates = new Set(states.map(({ rate }) => digits(rate!)));
      return `predicted ${[...rates].join(" or ")}`;
    }
  };

  return { openShapes, play };
};

/** An angle as the game writes it. */
const turned = (angle: number): number => ((angle % 360) + 360) % 360;
