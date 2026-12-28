// The Research grid for the `buy` mode's tests, on top of the trip's stand-in
// for the game: the desk, the squares, the panel of the selected one and its
// UPGRADE, as the game's code has them (docs/game-data/research.md).

import { planBuys } from "../../../../../shared/research/buy-plan";
import {
  isSquareOpen,
  type ResearchAccount,
} from "../../../../../shared/research/rules";
import { SQUARES } from "../../../../../shared/research/tables";
import type { RawJson } from "../../../../../types/raw-json";
import type { Point, Target } from "../../../../game/game";
import { namedTargets, perTarget } from "../../../../game/game";
import { Key } from "../../../keys";
import type { BuysDeps } from "../buy";
import { nameOnScreen } from "../grid-screen";
import { createSim } from "./game-sim";

const TOWN = 300;
const DESK: Point = { x: 235, y: 160 };
/** The game closes the screen after a buy of these. */
const GIVES_LENS = [72, 91];

/** What a click on UPGRADE does; it works when the list runs out. */
export type UpgradeOutcome = "works" | "lost" | "keeps-point" | "takes-two";

export type BuySimOptions = {
  account: ResearchAccount;
  points: number;
  save: (levels: readonly number[], map: number) => RawJson;
  upgrades?: UpgradeOutcome[];
  /** Clicks on a square that do nothing, by their place, from 0. */
  lostSelects?: readonly number[];
  map?: number;
  /** Steps to the left until the desk is in view; none by default. */
  stepsToDesk?: number;
  /** Called before every call to the game. */
  onCall?: (op: string, sim: BuySimState) => void;
};

export type BuySimState = {
  levels: number[];
  points: number;
  /** The Research level. */
  level: number;
  selected: number | null;
  open: boolean;
  frozen: boolean;
  /** The square selected at each click on UPGRADE; null for none. */
  upgraded: (number | null)[];
  /** Other names than the app's table has. */
  names: Map<number, string>;
};

export const createBuySim = (options: BuySimOptions) => {
  const state: BuySimState = {
    levels: options.account.squares.map(({ level }) => level),
    points: options.points,
    level: options.account.level,
    selected: null,
    open: false,
    frozen: false,
    upgraded: [],
    names: new Map(),
  };
  const outcomes = [...(options.upgrades ?? [])];
  let selects = 0;
  let stepsToDesk = options.stepsToDesk ?? 0;
  let frame = 0;
  const base = createSim(
    {
      map: options.map ?? 251,
      rolls: 0,
      missing: [],
      onCall: (op) => options.onCall?.(op, state),
    },
    ({ map }) => options.save(state.levels, map)
  );
  const inner = base.deps.game;

  const upgrade = () => {
    const { selected } = state;
    state.upgraded.push(selected);
    const outcome = outcomes.shift() ?? "works";
    if (
      selected === null ||
      outcome === "lost" ||
      state.points < 1 ||
      state.levels[selected]! >= SQUARES.get(selected)!.maxLevel
    ) {
      return;
    }
    state.levels[selected]!++;
    state.points -= { works: 1, "keeps-point": 0, "takes-two": 2 }[outcome];
    if (selected === 50) {
      state.points += Math.floor(state.level / 10);
    }
    if (GIVES_LENS.includes(selected)) {
      state.open = false;
    }
  };
  const clickGrid = ({ x, y }: Point) => {
    if (x >= 507 && x <= 602 && y >= 443 && y <= 480) {
      upgrade();
      return;
    }
    const square = Math.floor((x - 14) / 30) + 20 * Math.floor((y - 55) / 30);
    const squares = state.levels.map((level) => ({ level, shape: null }));
    if (y < 410 && x < 609 && isSquareOpen(squares, square)) {
      if (!options.lostSelects?.includes(selects++)) {
        state.selected = state.selected === square ? null : square;
      }
    }
  };

  const text = (y: number): string => {
    const { selected } = state;
    if (y === 552) {
      return `Lv.${state.level}`;
    }
    if (selected === null) {
      return y === 449 ? `AvailablePoints:${state.points}` : "";
    }
    return y === 425
      ? (state.names.get(selected) ?? nameOnScreen(selected)!)
      : y === 424
        ? `?${state.levels[selected]}/${SQUARES.get(selected)!.maxLevel}`
        : "";
  };
  let shown: { text: Map<number, string>; id: string } | null = null;
  const look = (async (target: Target) => {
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
          stepsToDesk <= 0 &&
          base.state.map === TOWN && { x: DESK.x - 31, y: DESK.y - 30 };
      return at ? [{ point: at, score: 1 }] : [];
    });
  }) as typeof inner.look;

  const deps: BuysDeps = {
    ...base.deps,
    plan: async (input) => planBuys(structuredClone(input)),
    clearScreen: async () => {
      state.open = false;
      return base.deps.clearScreen();
    },
    game: {
      ...inner,
      look,
      key: async (key, o) => {
        await inner.key(key, o);
        if (key === Key.LEFT && base.state.map === TOWN && !state.open) {
          stepsToDesk--;
        }
      },
      click: async (point, o) => {
        await inner.click(point, o);
        if (state.open) {
          clickGrid(point);
        } else if (
          base.state.map === TOWN &&
          stepsToDesk <= 0 &&
          point.x === DESK.x &&
          point.y === DESK.y
        ) {
          state.open = true;
          state.selected = null;
        }
      },
      readText: async (request, o) => {
        const { y } = request.region;
        if (!state.open || y === 49) {
          return inner.readText(request, o);
        }
        options.onCall?.("readText", state);
        if (!state.frozen || shown === null) {
          shown = {
            text: new Map(
              [424, 425, 449, 552].map((line) => [line, text(line)])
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
    logs: base.logs,
    character: base.state,
    input: base.input,
    saves: base.saves,
    published: base.published,
    appRestarted: base.appRestarted,
  };
};
