// The whole of Research for Research Auto's tests (#420), on top of the trip's
// stand-in for the game: the desk, the grid with its squares and Grid shapes,
// the clipboard with its Lenses, and the numbers on the screen. What the game
// loses is in the sims of the one-use modes; here a drag, a buy or a visit
// either works or fails for good.

import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { parseResearch } from "../../../../../parsers/research";
import type { ResearchCycleSummary } from "../../../../../shared/research/cycle-summary";
import {
  ALL_JOBS,
  type ResearchSwitches,
} from "../../../../../shared/research/due";
import { planLensJob } from "../../../../../shared/research/lens-job";
import { planJob } from "../../../../../shared/research/plan";
import {
  expPerHour,
  insightPerHour,
  lensSum,
  type OutsideMultiplier,
  owned,
  type ResearchAccount,
} from "../../../../../shared/research/rules";
import { savedAccountOf } from "../../../../../shared/research/saved-account";
import { planShapeJob } from "../../../../../shared/research/shape-job";
import {
  playSteps,
  shapeAt,
  type ShapeGrid,
} from "../../../../../shared/research/shapes";
import {
  COLUMNS,
  SHAPES,
  SQUARES,
} from "../../../../../shared/research/tables";
import { MULTIPLIER } from "../../../../../shared/research/testing/known-account";
import type { RawJson } from "../../../../../types/raw-json";
import type { Lens } from "../../../../../types/research";
import type { Point, Target } from "../../../../game/game";
import { namedTargets, perTarget } from "../../../../game/game";
import { runResearchAuto } from "../auto";
import { createAutoMemory } from "../auto-memory";
import { nameOnScreen, UPGRADE } from "../grid-screen";
import { ADJUST_SHAPES } from "../shape-screen";
import { createSim, type SimOptions } from "./game-sim";
import { lensSlots } from "./lens-sim";

/** The pictures of the desk and its screen; the others are the trip's. */
const AT_DESK = /world-7\/research\/(?:desk_|exit)/;
const RESEARCH_SKILL = 20;
const TOWN = 300;
const DESK: Point = { x: 235, y: 160 };
const EXIT: Point = { x: 922, y: 53 };
const TITLE_BAR = 32;

const RESEARCH = parseResearch(sampleSave)!;
export const ACCOUNT = savedAccountOf(RESEARCH)!.account;
export const CHARACTER = savedAccountOf(RESEARCH)!.character;

/** The account with 8 Observations found and 5 Lenses on them: a plan takes
 *  about a tenth of a second, not seconds, and still moves every Lens. */
export const SMALL: Pick<ResearchAccount, "observations" | "lenses"> = {
  observations: ACCOUNT.observations.map((one, o) => ({
    ...one,
    found: o < 8,
  })),
  lenses: ACCOUNT.lenses
    .filter((_, slot) => slot % 3 === 0)
    .map((lens, slot) => ({ ...lens, observation: slot })),
};

/** Grid shape 3 lies away from its squares, so a plan brings it back. */
const GRID_TO_MEND = playSteps(
  { squares: ACCOUNT.squares, shapes: RESEARCH.shapes.slice(0, 4) },
  [{ shape: 3, passes: 1, to: { x: 30, y: 60 } }]
);
/** By slot: good for the EXP of today, so the plan's investment lowers it. */
const LENSES_FOR_TODAY = [10, 10, 9, 8, 9, 5, 8, 5, 4, 4, 2, 7, 1, 2];

/** 11 Observations found, all the Lenses on them: buys, Lenses and Grid shapes
 *  are due as on the full account, for a fraction of its planning (#653). */
export const MEDIUM = {
  account: {
    observations: ACCOUNT.observations.map((one, o) => ({
      ...one,
      found: o < 11,
    })),
    lenses: ACCOUNT.lenses.map((lens, slot) => ({
      ...lens,
      observation: LENSES_FOR_TODAY[slot]!,
    })),
    squares: GRID_TO_MEND.squares,
  } satisfies Partial<ResearchAccount>,
  shapes: GRID_TO_MEND.shapes,
  /** What a trip goes for, on Seaweed Street. */
  missing: 11,
};

/** Plans take up to seconds, and the tests ask for the same ones. */
const answers = new Map<string, unknown>();
const once =
  <Request, Answer>(name: string, answer: (request: Request) => Answer) =>
  async (request: Request): Promise<Answer> => {
    const key = `${name}${JSON.stringify(request)}`;
    if (!answers.has(key)) {
      answers.set(key, answer(structuredClone(request)));
    }
    return structuredClone(answers.get(key)) as Answer;
  };
const plan = once("plan", planJob);
const lensJob = once("lenses", planLensJob);
const shapeJob = once("shapes", planShapeJob);

export type AutoSimState = {
  /** What the game has. */
  account: ResearchAccount;
  lenses: Lens[];
  grid: ShapeGrid;
  outside: OutsideMultiplier;
  open: boolean;
  /** Buys in the game, by square. */
  bought: number[];
  drags: number;
  /** The desk takes no click. */
  deskIsGone: boolean;
  /** The Research screen stays open on Escape (seen live, #550). */
  ignoresEscape: boolean;
  /** Lens drags do nothing. */
  lensesStick: boolean;
  /** UPGRADE does nothing. */
  upgradeSticks: boolean;
  /** The screen shows this many times the rate once a Lens moved. */
  offOnceMoved: number;
};

export const createAutoSim = (
  options: Partial<SimOptions> & {
    account?: Partial<ResearchAccount>;
    /** Where the Grid shapes lie at the start. */
    shapes?: ShapeGrid["shapes"];
    /** The Research Points left at the start: the game has more than the Save
     *  explains. */
    points?: number;
    switches?: Partial<ResearchSwitches>;
  } = {}
) => {
  const missing = options.missing ?? [];
  const start: ResearchAccount = {
    ...ACCOUNT,
    observations: ACCOUNT.observations.map((one, o) =>
      missing.includes(o)
        ? { ...one, found: false }
        : [26, 27, 28].includes(o)
          ? { ...one, found: true }
          : one
    ),
    ...options.account,
  };
  const state: AutoSimState = {
    account: start,
    lenses: start.lenses.map((lens) => ({ x: 860, y: 380, ...lens })),
    grid: {
      squares: start.squares,
      shapes: options.shapes ?? RESEARCH.shapes.slice(0, 4),
      offeredAgain: new Set(),
    },
    outside: MULTIPLIER,
    open: false,
    bought: [],
    drags: 0,
    deskIsGone: false,
    ignoresEscape: false,
    lensesStick: false,
    upgradeSticks: false,
    offOnceMoved: 1,
  };
  let shapesMode = false;
  let square: number | null = null;
  let shape: number | null = null;
  let mouse: Point = { x: 0, y: 0 };
  let lastMove = mouse;
  let hasMoved = false;
  let frame = 0;

  const found = (): number[] => base.state.found;
  const isFound = (o: number): boolean =>
    Boolean(state.account.observations[o]?.found) || found().includes(o);
  const accountNow = (lenses = state.lenses): ResearchAccount => ({
    ...state.account,
    lenses,
    squares: state.grid.squares,
    observations: state.account.observations.map((one, o) =>
      found().includes(o) ? { ...one, found: true } : one
    ),
  });
  const saveOf = ({
    map,
    rolls,
    found: finds,
  }: {
    map: number;
    rolls: number;
    found: number[];
  }): RawJson => {
    const research = JSON.parse(sampleSave.data.Research) as number[][];
    research[0] = state.grid.squares.map(({ level }) => level);
    research[1] = state.grid.squares.map((one) => one.shape ?? -1);
    research[2] = state.account.observations.map((one, o) =>
      Number(one.found || finds.includes(o))
    );
    research[5] = lensSlots(state.lenses);
    for (const [i, { x, y, angle }] of state.grid.shapes.entries()) {
      research[6]!.splice(4 * i, 3, x, y, angle);
    }
    research[7]![2] = rolls;
    research[7]![7] = state.lenses.length;
    return {
      ...sampleSave,
      data: {
        ...sampleSave.data,
        Research: JSON.stringify(research),
        CurrentMap_2: map,
        Lv0_2: sampleSave.data.Lv0_2.map((level, skill) =>
          skill === RESEARCH_SKILL ? state.account.level : level
        ),
      },
    } as unknown as RawJson;
  };
  const base = createSim(
    { map: 251, rolls: 0, ...options, missing },
    // The first Save is made before `base` is there.
    (now) => saveOf(now)
  );
  const inner = base.deps.game;

  const pointsBy = (squares: ResearchAccount["squares"]): number =>
    owned({ ...start, squares }).value.pointsLeft;
  const points = (): number =>
    (options.points ?? 0) +
    pointsBy(state.grid.squares) -
    pointsBy(start.squares);

  // ── The clipboard ────────────────────────────────────────────────────────

  const observationAt = ({ x, y }: Point): number | null => {
    const column = Math.floor((x - 642) / 38);
    const row = Math.floor((y - 71) / 40);
    const o = column + 8 * row;
    return column >= 0 && column < 8 && row >= 0 && o < 43 ? o : null;
  };
  const middleOf = ({ observation, x, y }: Lens, slot: number): Point => {
    if (observation === null) {
      return { x: x + 18, y: y + 50 };
    }
    const here = state.lenses.flatMap((lens, i) =>
      lens.observation === observation ? [i] : []
    );
    const by = here.length === 1 ? 0 : here.indexOf(slot) === 0 ? -6 : 6;
    return {
      x: 658 + 38 * (observation % 8) + by,
      y: 87 + 40 * Math.floor(observation / 8) + by,
    };
  };
  const dragLens = (from: Point, to: Point): void => {
    const slot = state.lenses.findIndex((lens, i) => {
      const { x, y } = middleOf(lens, i);
      return Math.hypot(from.x - x, from.y - y) < 13;
    });
    if (slot < 0 || state.lensesStick) {
      return;
    }
    hasMoved = true;
    const o = observationAt(to);
    const at = o !== null && isFound(o) ? o : null;
    state.lenses = state.lenses.map((lens, i) =>
      i === slot
        ? at === null
          ? { ...lens, observation: null, x: to.x - 18, y: to.y - 50 }
          : { ...lens, observation: at }
        : lens
    );
  };

  // ── The grid ─────────────────────────────────────────────────────────────

  const pressShape = ({ x, y }: Point): number | null => {
    const hit = shapeAt(state.grid.shapes, { x, y: y - TITLE_BAR });
    shape = hit ?? shape;
    return hit;
  };
  const clickScreen = (point: Point): void => {
    if (point.x === EXIT.x && point.y === EXIT.y) {
      state.open = false;
      return;
    }
    if (point.x === ADJUST_SHAPES.x && point.y === ADJUST_SHAPES.y) {
      shapesMode = !shapesMode;
      shape = null;
      return;
    }
    if (point.x === UPGRADE.x && point.y === UPGRADE.y) {
      if (square !== null && !state.upgradeSticks && points() > 0) {
        const at = square;
        state.bought.push(at);
        state.grid = {
          ...state.grid,
          squares: state.grid.squares.map((one, i) =>
            i === at ? { ...one, level: one.level + 1 } : one
          ),
        };
      }
      return;
    }
    if (point.x > 625 || point.y > 407) {
      return;
    }
    if (shapesMode) {
      const hit = pressShape(point);
      if (hit !== null) {
        state.grid = playSteps(state.grid, [{ shape: hit, passes: 3 }]);
      }
      return;
    }
    const at =
      Math.floor((point.x - 14) / 30) +
      COLUMNS * Math.floor((point.y - 55) / 30);
    square = square === at ? null : at;
  };

  // ── The numbers ──────────────────────────────────────────────────────────

  const text = (y: number): string => {
    const over = observationAt(mouse);
    const isOver = over !== null && isFound(over);
    const account = accountNow();
    const rate =
      expPerHour(account, state.outside).value *
      (hasMoved ? state.offOnceMoved : 1);
    const sum = lensSum(account).value;
    const multiplier = sum > 0 ? rate / sum : 0;
    const show = (value: number): string =>
      Math.round(value).toLocaleString("en-US");
    switch (y) {
      case 552:
        return `Lv.${state.account.level}`;
      case 449:
        return shapesMode || square !== null
          ? ""
          : `AvailablePoints:${points()}`;
      case 432:
        return isOver ? "" : `CURRENTRESEARCH:${show(rate)}XP/HR??`;
      case 454:
        return isOver
          ? `RESEARCHRATE:${show(
              multiplier *
                lensSum(
                  accountNow(
                    state.lenses.filter(
                      ({ kind, observation }) =>
                        kind === "kaleidoscope" || observation === over
                    )
                  )
                ).value
            )}XP/HR?`
          : "";
      case 472:
        return isOver
          ? `INSIGHTRATE:${show(multiplier * (insightPerHour(account).value[over] ?? 0))}/HR?`
          : "";
      case 424:
        return square === null
          ? ""
          : `?${state.grid.squares[square]!.level}/${SQUARES.get(square)!.maxLevel}`;
      case 425:
        return square !== null
          ? nameOnScreen(square)!
          : shapesMode && shape !== null
            ? SHAPES[shape]!.name.toUpperCase()
                .replaceAll(" ", "")
                .replaceAll("O", "0")
                .replaceAll(/[ENSQ]/g, "?")
            : "";
      case 441: {
        const place = shape === null ? null : state.grid.shapes[shape]!;
        return shapesMode && place
          ? `Locatedat?${place.x}?${place.y}?witha${place.angle}?rotation`
          : "";
      }
      case 443:
        return shapesMode && shape === null
          ? "Dragshapesaroundtoboostyourgridbonuses?"
          : "";
      default:
        return "";
    }
  };

  const summaries: ResearchCycleSummary[] = [];
  const auto = createAutoMemory();
  const plans: Parameters<typeof planJob>[0][] = [];
  const switches = { ...ALL_JOBS, ...options.switches };
  const deps: Parameters<typeof runResearchAuto>[0] = {
    ...base.deps,
    auto,
    sessionId: "session",
    switches,
    plan: async (input) => {
      plans.push(input);
      return plan(input);
    },
    lensJob,
    shapeJob,
    isLocked: async () => false,
    keep: (summary) => summaries.push(summary),
    clearScreen: async () => {
      state.open &&= state.ignoresEscape;
      await base.deps.clearScreen();
    },
    game: {
      ...inner,
      look: (async (target: Target) => {
        const isOurs = Object.values(namedTargets(target)).some(({ image }) =>
          AT_DESK.test(image)
        );
        if (!isOurs) {
          return inner.look(target);
        }
        return perTarget(target, ({ image }) => {
          const at = image.endsWith("exit")
            ? state.open && EXIT
            : image.endsWith("desk_left") &&
              !state.open &&
              !state.deskIsGone &&
              base.state.map === TOWN && { x: DESK.x - 31, y: DESK.y - 30 };
          return at ? [{ point: at, score: 1 }] : [];
        });
      }) as typeof inner.look,
      click: async (point, o) => {
        await inner.click(point, o);
        mouse = lastMove = point;
        if (state.open) {
          clickScreen(point);
        } else if (
          base.state.map === TOWN &&
          point.x === DESK.x &&
          point.y === DESK.y
        ) {
          state.open = true;
          shapesMode = false;
          square = null;
        }
      },
      hover: async (point) => {
        await inner.hover(point);
        if (state.open) {
          mouse = lastMove;
          lastMove = point;
        }
      },
      drag: async (from, to, o) => {
        await inner.drag(from, to, o);
        state.drags++;
        mouse = lastMove = to;
        if (from.x > 625) {
          dragLens(from, to);
          return;
        }
        const hit = shapesMode ? pressShape(from) : null;
        if (hit !== null) {
          const at = state.grid.shapes[hit]!;
          state.grid = playSteps(state.grid, [
            {
              shape: hit,
              passes: 1,
              to: { x: at.x + to.x - from.x, y: at.y + to.y - from.y },
            },
          ]);
        }
      },
      readText: async (request, o) => {
        const { y } = request.region;
        return !state.open || y === 49
          ? inner.readText(request, o)
          : { text: text(y), places: [], frame: `frame-${++frame}` };
      },
    },
  };
  return {
    deps,
    state,
    switches,
    auto,
    summaries,
    plans,
    logs: base.logs,
    saves: base.saves,
    character: base.state,
    input: () =>
      base.calls.filter(({ op }) =>
        ["click", "clickWhenSeen", "hover", "scroll", "key", "drag"].includes(
          op
        )
      ),
    /** `ms` later the app has a Save of the game as it is then. */
    later: async (ms: number) => {
      base.saves.unshift(ms);
      await base.deps.save.waitForNewer(0, { timeoutMs: ms });
    },
    where: () =>
      state.lenses
        .map(({ kind, observation }) => `${kind![0]}${observation ?? "-"}`)
        .sort(),
    points,
  };
};
