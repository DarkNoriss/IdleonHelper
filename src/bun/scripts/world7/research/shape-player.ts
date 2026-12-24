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
import type { AwayLog } from "../../_shared/away/away";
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
/** Of 1e9: a predicted rate this near it may read either way. */
const SHORT_FROM = 0.9999;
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

export const digits = (value: number): string =>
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
  presses: number;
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
    let presses = 0;
    const fail = (reason: string): MoveFailure => ({
      ok: false,
      reason: `${moveText(move)}: ${reason}`,
      expected: {
        shapes: placed,
        owners: states.map(({ state }) => state.owners),
      },
      sameFrames: frames.size === 1 && !frames.has(undefined),
      presses,
    });

    const isThere = (panel: ShapePanel | null, place: Point): boolean =>
      panel?.kind === "selected" &&
      (panel.shape ?? shape) === shape &&
      samePlace(panel, place);

    await readTotal(frames);

    /** Where the shapes lie as the screen last had it. */
    let current = [...lying];

    /** What a panel that does not have the shape in its place says. The panel
     *  stays with the shape pressed before when a press was lost: that one lies
     *  where it is known to. */
    const notThere = (
      panel: ShapePanel
    ): { isLost: boolean; where: string; other: string | null } => {
      if (panel.kind === "none") {
        return { isLost: true, where: "no Grid shape selected", other: null };
      }
      const where = `Located at ${placeText(panel)}`;
      const isLost = current.some((place) => samePlace(place, panel));
      const isOther = panel.shape !== null && panel.shape !== shape;
      if (!isLost && !isOther) {
        current = current.map((place, i) =>
          i === shape ? { x: panel.x, y: panel.y, angle } : place
        );
      }
      return {
        isLost,
        where,
        other:
          !isLost && isOther
            ? `the mouse took the ${shapeName(panel.shape!)}, now at ${placeText(panel)}`
            : null,
      };
    };

    let drags = 0;
    /** Drags the shape on until it is in its place; why it is not. */
    const bring = async (): Promise<string | null> => {
      let where = "";
      while (drags < DRAGS) {
        const at = current[shape]!;
        const from = pressPoint(current, shape);
        if (from === null) {
          return `a Grid shape with a higher number covers it at ${placeText(at)}`;
        }
        drags++;
        const end = { x: from.x + to.x - at.x, y: from.y + to.y - at.y };
        await game.drag(onFrame(from), onFrame(end), { instant: true });
        const panel = await until(
          () => readShapePanel(game),
          (seen) => isThere(seen, to)
        );
        frames.add(panel?.frame);
        if (panel === null) {
          return "the screen does not say where it lies";
        }
        if (isThere(panel, to)) {
          current = placed;
          return panel.kind === "selected" && panel.angle !== turned(angle)
            ? `it lies at ${panel.angle}°, and the Save has ${turned(angle)}°`
            : null;
        }
        const seen = notThere(panel);
        if (seen.other !== null) {
          return seen.other;
        }
        ({ where } = seen);
        log(
          "warn",
          `${moveText(move)}: the drag ${seen.isLost ? "did nothing" : "ended beside it"} (predicted ${placeText(to)}, read ${where})${drags < DRAGS ? ": drag it on" : ""}`
        );
      }
      return `${DRAGS} drags did not bring it there: predicted ${placeText(to)}${where === "" ? "" : `, read ${where}`}`;
    };

    if (move.kind !== "press") {
      const failure = await bring();
      if (failure !== null) {
        return fail(failure);
      }
    }

    // ── The press that settles it ─────────────────────────────────────────
    const point = pressPoint(placed, shape);
    if (point === null) {
      return fail("a Grid shape with a higher number covers it there");
    }
    const isTold = states.every(({ rate }) => rate !== null);
    const fits = (total: Total) =>
      states.filter(
        ({ rate }) =>
          rate !== null &&
          (typeof total === "number"
            ? rate < MOST_DIGITS * SHORT_FROM && agrees(total, rate)
            : total === "short" && rate >= MOST_DIGITS * SHORT_FROM)
      );
    const rates = new Set(
      states.map(({ rate }) => (rate === null ? "" : digits(rate)))
    );
    const ratesText = `predicted ${[...rates].join(" or ")}`;
    let last: Total | undefined;
    let lastText = "";
    while (presses < PRESSES) {
      presses++;
      await game.click(onFrame(point), { holdTime: SETTLE_MS });
      const total = await until(
        () => readTotal(frames),
        (read) => (isTold ? fits(read).length > 0 : read !== null)
      );
      const panel = await until(
        () => readShapePanel(game),
        (seen) => isThere(seen, to)
      );
      if (panel === null) {
        frames.add(undefined);
        return fail("the screen does not say where it lies after a press");
      }
      if (!isThere(panel, to)) {
        const { isLost, where, other } = notThere(panel);
        if (other !== null) {
          return fail(other);
        }
        lastText = `after ${PRESSES} presses the screen does not have it there: read ${where}`;
        log(
          "warn",
          `${moveText(move)}: after a press the screen has ${where}, predicted ${placeText(to)}${isLost ? ": press it again" : ": drag it on"}`
        );
        const failure = isLost ? null : await bring();
        if (failure !== null) {
          return fail(failure);
        }
        last = undefined;
        continue;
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
        lastText = `the total rate after ${PRESSES} presses: ${ratesText}, read ${totalText(total)}`;
        if (presses < PRESSES) {
          log(
            "warn",
            `${moveText(move)}: the total rate is not the predicted one (${ratesText}, read ${totalText(total)}): press it again`
          );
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
      } else {
        lastText = `the total rate does not settle in ${PRESSES} presses: read ${totalText(total)}`;
      }
      last = total;
    }
    return fail(lastText);
  };

  return { openShapes, play };
};

/** An angle as the game writes it. */
const turned = (angle: number): number => ((angle % 360) + 360) % 360;
