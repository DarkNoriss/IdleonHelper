// The Research screen for the `shapes` mode's tests, on top of the trip's
// stand-in for the game: the desk, the grid with its Grid shapes as the game's
// code moves them (docs/game-data/research.md), the panel under it and the
// total rate. The rate comes from the rules, with the multiplier the test
// gives.

import {
  expPerHour,
  openObservations,
  type OutsideMultiplier,
  type ResearchAccount,
} from "../../../../../shared/research/rules";
import {
  planShapeJob,
  type ShapeJob,
} from "../../../../../shared/research/shape-job";
import {
  playSteps,
  shapeAt,
  type ShapeGrid,
} from "../../../../../shared/research/shapes";
import { SHAPES } from "../../../../../shared/research/tables";
import type { RawJson } from "../../../../../types/raw-json";
import type { GridShape } from "../../../../../types/research";
import type { Point, Target } from "../../../../game/game";
import { namedTargets, perTarget } from "../../../../game/game";
import { Key } from "../../../keys";
import type { ShapesDeps } from "../shapes";
import { createSim } from "./game-sim";

const TOWN = 300;
const DESK: Point = { x: 235, y: 160 };
const TITLE_BAR = 32;

/** The clipboard with the Observations begins to its right. */
const isOnGrid = ({ x, y }: Point): boolean => x < 625 && y <= 407;

/** A plan takes up to a second, and most tests ask for the same one. */
const planned = new Map<string, ShapeJob>();

/** What a drag does; it works when the list runs out. `frozen`: it works, and
 *  the screen shows nothing new from then on. */
export type DragOutcome = "works" | "lost" | "short" | "frozen";

export type ShapeSimOptions = {
  account: ResearchAccount;
  shapes: readonly GridShape[];
  /** What the game's Research multiplier is outside a plan. */
  outside: OutsideMultiplier;
  save: (grid: ShapeGrid, map: number) => RawJson;
  drags?: DragOutcome[];
  /** Presses that end before the game has gone over the squares, the first
   *  ones; it does not in the drag before one either. */
  weakPresses?: number;
  /** Drags before the one that is the first weak press. */
  weakAfter?: number;
  /** The Grid shape whose first press without a drag the game does not take. */
  lostPress?: number;
  /** Whether the game draws a frame between a press and its drag. */
  passesBefore?: boolean;
  /** Clicks on ADJUST SHAPES the game does not take, the first ones. */
  lostAdjusts?: number;
  given?: unknown;
  map?: number;
  /** Steps to the left until the desk is in view; none by default. */
  stepsToDesk?: number;
  onCall?: (op: string, sim: ShapeSimState) => void;
};

export type ShapeSimState = {
  grid: ShapeGrid;
  outside: OutsideMultiplier;
  /** Its Insight levels may rise; the game counts them when the screen opens. */
  account: ResearchAccount;
  open: boolean;
  shapesMode: boolean;
  /** A press on the grid outside the shapes mode: it selects a square. */
  squaresPressed: number;
};

export const createShapeSim = (options: ShapeSimOptions) => {
  const state: ShapeSimState = {
    grid: {
      squares: options.account.squares,
      shapes: options.shapes.map((place) => ({ ...place })),
      offeredAgain: new Set(),
    },
    outside: options.outside,
    account: options.account,
    open: false,
    shapesMode: false,
    squaresPressed: 0,
  };
  const drags = [...(options.drags ?? [])];
  let { weakPresses = 0, lostAdjusts = 0 } = options;
  let lostPress = options.lostPress ?? null;
  let { stepsToDesk = 0, weakAfter = 0 } = options;
  let selected: number | null = null;
  let frame = 0;
  let counted = options.account.counted;
  const countAnew = (): void => {
    const { observations, level } = state.account;
    const open = observations.slice(
      0,
      openObservations({ level, observations })
    );
    counted = {
      insightLevels: open.reduce(
        (sum, { insightLevel }) => sum + insightLevel,
        0
      ),
      finds: open.filter(({ found }) => found).length,
    };
  };
  let isFrozen = false;
  const base = createSim(
    {
      map: options.map ?? 251,
      rolls: 0,
      missing: [],
      auto: "on",
      onCall: (op) => options.onCall?.(op, state),
    },
    ({ map }) => options.save(state.grid, map)
  );
  const inner = base.deps.game;

  const play = (shape: number, passes: number, to?: Point): void => {
    state.grid = playSteps(state.grid, [
      to ? { shape, to, passes } : { shape, passes },
    ]);
  };
  /** Selects what the press takes; null when nothing of the grid does. */
  const press = ({ x, y }: Point): number | null => {
    if (!state.open || !isOnGrid({ x, y })) {
      return null;
    }
    if (!state.shapesMode) {
      state.squaresPressed++;
      return null;
    }
    const shape = shapeAt(state.grid.shapes, { x, y: y - TITLE_BAR });
    selected = shape ?? selected;
    return shape;
  };

  const text = (y: number): string => {
    if (y === 552) {
      return `Lv.${state.account.level}`;
    }
    if (y === 449) {
      return state.shapesMode ? "" : "AvailablePoints:11";
    }
    if (y === 432) {
      const rate = Math.round(
        expPerHour(
          { ...state.account, squares: state.grid.squares, counted },
          state.outside
        ).value
      );
      return `CURRENTRESEARCH:${rate < 1e9 ? rate.toLocaleString("en-US") : "1?23?"}XP/HR??`;
    }
    if (!state.shapesMode) {
      return "";
    }
    const place = selected === null ? null : state.grid.shapes[selected]!;
    if (y === 443) {
      return place ? "" : "Dragshapesaroundtoboostyourgridbonuses?";
    }
    if (y === 441 && place) {
      return `Locatedat?${place.x}?${place.y}?witha${place.angle}?rotation`;
    }
    return y === 425 && place
      ? SHAPES[selected!]!.name.toUpperCase()
          .replaceAll(" ", "")
          .replaceAll("O", "0")
          .replaceAll(/[ENSQ]/g, "?")
      : "";
  };

  const { shapes: memory, lenses } = base.deps.memories;
  let shown: { text: Map<number, string>; id: string } | null = null;
  const deps: ShapesDeps = {
    ...base.deps,
    given: options.given,
    plan: async (request) => {
      const asked = JSON.stringify(request);
      const job = planned.get(asked) ?? planShapeJob(JSON.parse(asked));
      planned.set(asked, job);
      return structuredClone(job);
    },
    clearScreen: async () => {
      state.open = false;
      return base.deps.clearScreen();
    },
    game: {
      ...inner,
      look: (async (target: Target) => {
        const isOurs = Object.values(namedTargets(target)).some(({ image }) =>
          image.includes("world-7/research/")
        );
        if (!isOurs) {
          return inner.look(target);
        }
        return perTarget(target, ({ image }) => {
          const at = image.endsWith("exit")
            ? state.open && { x: 922, y: 53 }
            : image.endsWith("desk_left") &&
              !state.open &&
              stepsToDesk === 0 &&
              base.state.map === TOWN && { x: DESK.x - 31, y: DESK.y - 30 };
          return at ? [{ point: at, score: 1 }] : [];
        });
      }) as typeof inner.look,
      click: async (point, o) => {
        await inner.click(point, o);
        if (
          !state.open &&
          base.state.map === TOWN &&
          point.x === DESK.x &&
          point.y === DESK.y
        ) {
          state.open = true;
          state.shapesMode = false;
          countAnew();
          return;
        }
        if (state.open && point.x === 100 && point.y === 450) {
          if (lostAdjusts > 0) {
            lostAdjusts--;
            return;
          }
          state.shapesMode = !state.shapesMode;
          selected = null;
          return;
        }
        if (
          state.shapesMode &&
          lostPress !== null &&
          isOnGrid(point) &&
          shapeAt(state.grid.shapes, {
            x: point.x,
            y: point.y - TITLE_BAR,
          }) === lostPress
        ) {
          lostPress = null;
          return;
        }
        const shape = press(point);
        if (shape !== null && weakPresses > 0 && weakAfter < 0) {
          weakPresses--;
        } else if (shape !== null) {
          play(shape, 3);
        }
      },
      key: async (key, o) => {
        await inner.key(key, o);
        if (
          key === Key.LEFT &&
          base.state.map === TOWN &&
          !state.open &&
          stepsToDesk > 0
        ) {
          stepsToDesk--;
        }
      },
      drag: async (from, to, o) => {
        options.onCall?.("drag", state);
        await inner.drag(from, to, o);
        const outcome = drags.shift() ?? "works";
        const isPressWeak = weakPresses > 0 && weakAfter <= 0;
        weakAfter--;
        const shape = outcome === "lost" ? null : press(from);
        if (shape === null) {
          return;
        }
        if (options.passesBefore) {
          play(shape, 1);
        }
        const by = outcome === "short" ? 0.5 : 1;
        const at = state.grid.shapes[shape]!;
        isFrozen ||= outcome === "frozen";
        play(shape, isPressWeak ? 0 : 1, {
          x: at.x + Math.round(by * (to.x - from.x)),
          y: at.y + Math.round(by * (to.y - from.y)),
        });
      },
      readText: async (request, o) => {
        const { y } = request.region;
        if (!state.open || y === 49) {
          return inner.readText(request, o);
        }
        if (!isFrozen || shown === null) {
          shown = {
            text: new Map(
              [425, 432, 441, 443, 449, 552].map((line) => [line, text(line)])
            ),
            id: `frame-${++frame}`,
          };
        }
        return { text: shown.text.get(y) ?? "", places: [], frame: shown.id };
      },
    },
  };
  return {
    deps,
    state,
    published: base.published,
    logs: base.logs,
    saves: base.saves,
    memory,
    lenses,
    character: base.state,
    drags: () => base.calls.filter(({ op }) => op === "drag"),
    where: () => state.grid.shapes.map(({ x, y }) => `${x},${y}`),
    owners: () => state.grid.squares.map(({ shape }) => shape),
  };
};
