// A small stand-in for the game, for the Observation trip's tests: the world
// map as its code answers clicks (docs/game-data/world-map.md), the sparkles
// and their panel, AUTO and the Save. Time is virtual: only `wait` moves it.

import { ARRIVALS } from "../../../../../shared/research/arrivals";
import { OBSERVATIONS } from "../../../../../shared/research/tables";
import {
  GAME_MAPS,
  townOf,
  worldOf,
  WORLDS,
} from "../../../../../shared/research/world-map";
import type {
  ResearchRate,
  ResearchTripState,
} from "../../../../../types/scripts";
import type { Point, ReadTextRequest } from "../../../../game/game";
import type { RunSave } from "../../../../save/run-save";
import type { SaveSnapshot } from "../../../../save/save-holder";
import { createFakeGame } from "../../../_shared/testing/fake-game";
import { createBuyMemory } from "../buy-memory";
import { createLensMemory } from "../lens-memory";
import { createTripMemory } from "../memory";
import type { Memories } from "../research-now";
import { createShapeMemory } from "../shape-memory";
import type { TripDeps } from "../trip";

/** `moved`: a miss after which the sparkles are elsewhere on the Frame until the
 *  character arrives anew (seen live at Observation 28). */
type Roll =
  | "miss"
  | "find"
  | "lost"
  | "moved"
  /** Counted only after `countsAfterMs`. */
  | "late"
  | "late find"
  /** Not taken, and the panel goes away for a second. */
  | "gone";

export type SimOptions = {
  map: number;
  rolls: number;
  missing: readonly number[];
  /** What each roll does; a miss when it runs out. */
  outcomes?: Roll[];
  /** When the game counts a `late` roll. */
  countsAfterMs?: number;
  auto?: "on" | "off";
  /** How long the AUTO button goes on showing what it was after a click. */
  autoShowsMs?: number;
  /** Clicks on AUTO the game does not take, the first ones. */
  lostAutoClicks?: number;
  /** How long the panel stays after the click that found it. */
  findShowsMs?: number;
  teleports?: number;
  /** Maps whose point does not take a click. */
  closed?: readonly number[];
  /** Maps whose sparkles are not where the table has them. */
  hidden?: readonly number[];
  /** The game takes only a scroll for a hover, as #394 saw. */
  ignoresHover?: boolean;
  /** The game goes by the move before the last one, as #411 saw on the Research
   *  screen. */
  movesLate?: boolean;
  /** Only the first move after a click counts, as #394 saw; a scroll's too. */
  oneMoveAClick?: boolean;
  /** How long each look at the game takes. */
  lookMs?: number;
  /** Called before every call to the game. */
  onCall?: (op: string, sim: SimState) => void;
};

export type SimState = {
  map: number;
  auto: "on" | "off";
  rolls: number;
  found: number[];
  teleportedTo: number[];
  /** Rolls really sent, by Observation. */
  rolled: number[];
};

const near = (a: Point, b: Point, x: number, y = x): boolean =>
  Math.abs(a.x - b.x) <= x && Math.abs(a.y - b.y) <= y;

export const createSim = (
  options: SimOptions,
  saveOf: (state: SimState) => SaveSnapshot["save"]
) => {
  const { missing, outcomes = [], closed = [], hidden = [] } = options;
  let clock = 1_800_000_000_000;
  let teleports = options.teleports ?? 100;
  const state: SimState = {
    map: options.map,
    auto: options.auto ?? "on",
    rolls: options.rolls,
    found: [],
    teleportedTo: [],
    rolled: [],
  };
  let cameFrom: number | null = null;
  let isMapOpen = false;
  let shown = 1;
  let selected: number | null = null;
  let mouse: Point | null = null;
  let lastMove: Point | null = null;
  let hasMovedMouse = false;
  let panelBackAt = 0;
  let hasMoved = false;

  const here = (): { observation: number; at: Point } | null => {
    if (hidden.includes(state.map) || hasMoved) {
      return null;
    }
    const observation = missing.find(
      (o) => OBSERVATIONS[o]!.map === state.map && !state.found.includes(o)
    );
    const arrivals = ARRIVALS.get(observation ?? -1);
    const arrival =
      arrivals?.inView.find(({ from }) => from === cameFrom) ??
      (arrivals?.hiddenFrom.includes(cameFrom ?? -1)
        ? undefined
        : arrivals?.inView.find(({ from }) => from === null));
    return observation === undefined || !arrival
      ? null
      : { observation, at: arrival.at };
  };
  let lastFind: {
    map: number;
    observation: number;
    at: Point;
    until: number;
  } | null = null;
  /** Rolls that the game has yet to count. */
  const late: { at: number; take: () => void }[] = [];
  const panel = () => {
    while (late.length > 0 && clock >= late[0]!.at) {
      late.shift()!.take();
    }
    if (
      lastFind &&
      mouse &&
      lastFind.map === state.map &&
      !isMapOpen &&
      clock < lastFind.until
    ) {
      return lastFind;
    }
    const sparkles = here();
    return sparkles &&
      mouse &&
      !isMapOpen &&
      clock >= panelBackAt &&
      near(mouse, sparkles.at, 44, 42)
      ? sparkles
      : null;
  };

  const teleport = () => {
    if (selected === null || selected === state.map || teleports < 1) {
      return;
    }
    teleports--;
    cameFrom = state.map;
    state.map = selected;
    state.teleportedTo.push(selected);
    isMapOpen = false;
    mouse = null;
    hasMoved = false;
  };
  const clickMap = (point: Point) => {
    if (near(point, { x: 316, y: 464 }, 30, 10)) {
      teleport();
      return;
    }
    const tab = (point.y - 86) / 32;
    if (point.x < 75 && Number.isInteger(tab)) {
      const world = WORLDS - tab;
      if (world === shown) {
        teleport();
      } else {
        shown = world;
        selected = townOf(world);
      }
      return;
    }
    const hit = [...GAME_MAPS].find(
      ([map, { point: at }]) =>
        worldOf(map) === shown && at && near(at, point, 3)
    )?.[0];
    if (hit === undefined || closed.includes(hit)) {
      return;
    }
    if (hit === selected) {
      teleport();
    } else {
      selected = hit;
    }
  };
  let { lostAutoClicks = 0 } = options;
  let autoShown: { was: "on" | "off"; until: number } | null = null;
  const autoButton = (): "on" | "off" =>
    autoShown !== null && clock < autoShown.until ? autoShown.was : state.auto;
  /** A press goes by where the mouse was before it, the worse of the two ways
   *  the game can take it: no move is sent with it (#803). */
  const clickWorld = (point: Point) => {
    const sparkles = panel();
    mouse = lastMove = point;
    hasMovedMouse = false;
    if (point.y > 505 && point.x > 415 && point.x < 470) {
      if (lostAutoClicks > 0) {
        lostAutoClicks--;
        return;
      }
      autoShown = {
        was: autoButton(),
        until: clock + (options.autoShowsMs ?? 0),
      };
      state.auto = state.auto === "on" ? "off" : "on";
    }
    // Nothing takes a click while a find shows.
    if (!sparkles || sparkles === lastFind || state.rolls < 1) {
      return;
    }
    const outcome = outcomes.shift() ?? "miss";
    if (outcome === "lost") {
      return;
    }
    if (outcome === "gone") {
      panelBackAt = clock + 1000;
      return;
    }
    const clickedAt = clock;
    const take = (): void => {
      state.rolls--;
      state.rolled.push(sparkles.observation);
      hasMoved = outcome === "moved";
      if (outcome === "find" || outcome === "late find") {
        state.found.push(sparkles.observation);
        lastFind = {
          map: state.map,
          ...sparkles,
          until: clickedAt + (options.findShowsMs ?? 4300),
        };
      }
    };
    if (outcome === "late" || outcome === "late find") {
      late.push({ at: clock + (options.countsAfterMs ?? 0), take });
    } else {
      take();
    }
  };

  const text = ({ region, glyphs }: ReadTextRequest): string => {
    if (region.y === 49) {
      if (!isMapOpen) {
        return "";
      }
      const isOther = selected !== null && selected !== state.map;
      const name = GAME_MAPS.get(isOther ? selected! : state.map)!.name;
      return `${isOther ? "Selected" : "Current"}Map:${name.replaceAll(" ", "")}`;
    }
    const sparkles = panel();
    if (!sparkles) {
      return "";
    }
    return glyphs.some(({ text: glyph }) => glyph === "#")
      ? `OBSERVATION#${sparkles.observation + 1}`
      : state.rolls > 0
        ? `ROLLSLEFT:${state.rolls}`
        : "NOROLLSLEFT";
  };

  const fake = createFakeGame(
    ({ image }) => {
      if (image === "ui/map") {
        return [{ x: 780, y: 540 }];
      }
      if (image === `ui/auto/auto_${autoButton()}`) {
        return [{ x: 443, y: 540 }];
      }
      const sparkles = image.endsWith("observation_panel") ? panel() : null;
      return sparkles ? [{ x: sparkles.at.x - 23, y: sparkles.at.y - 81 }] : [];
    },
    undefined,
    (request) => ({ text: text(request), places: [] })
  );
  const called = (op: string) => options.onCall?.(op, state);
  const { game } = fake;
  const sim: typeof game = {
    ...game,
    look: (async (target: never, o?: never) => {
      called("look");
      clock += options.lookMs ?? 0;
      return game.look(target, o);
    }) as typeof game.look,
    clickWhenSeen: async (target, o) => {
      called("clickWhenSeen");
      if (!isMapOpen) {
        clickWorld({ x: 780, y: 540 });
      }
      isMapOpen = true;
      shown = worldOf(state.map);
      selected = null;
      return game.clickWhenSeen(target, o);
    },
    click: async (point, o) => {
      called("click");
      await game.click(point, o);
      if (isMapOpen) {
        clickMap(point);
      } else {
        clickWorld(point);
      }
    },
    hover: async (point) => {
      called("hover");
      await game.hover(point);
      if (options.movesLate) {
        const isMove = point.x !== lastMove?.x || point.y !== lastMove.y;
        mouse = isMove ? lastMove : mouse;
        lastMove = point;
      } else if (
        !options.ignoresHover &&
        !(options.oneMoveAClick && hasMovedMouse)
      ) {
        mouse = lastMove = point;
        hasMovedMouse = true;
      }
    },
    scroll: async (point, ...rest) => {
      await game.scroll(point, ...rest);
      if (!(options.oneMoveAClick && hasMovedMouse)) {
        mouse = lastMove = point;
        hasMovedMouse = true;
      }
    },
    classify: async (request) => {
      await game.classify(request);
      return request.regions.map((_, i) => ({
        image: null,
        score: 0,
        nonZeroPixels: isMapOpen && WORLDS - i === shown ? 427 : 0,
      }));
    },
  };

  const snapshot = (): SaveSnapshot => {
    const saved = saveOf(state);
    return {
      // The game's clock goes on, so no two Saves it writes are the same.
      save: { ...saved, data: { ...saved.data, CloudsaveTimer: clock / 1000 } },
      lastUpdated: clock,
      receivedAt: clock,
      fromCache: false,
    };
  };
  let latest = snapshot();
  /** When the next Saves come, ms from the wait; none left, none comes. */
  const saves: number[] = [];
  const save: RunSave = {
    latest: () => latest,
    waitForNewer: async (_after, { timeoutMs }) => {
      const comes = saves.shift();
      if (comes === undefined || comes > timeoutMs) {
        clock += timeoutMs;
        return null;
      }
      clock += comes;
      latest = snapshot();
      return latest;
    },
  };

  const logs: string[] = [];
  const keptFrames: string[] = [];
  /** What the page and the alerts are told. */
  const published: {
    rate: ResearchRate | null;
    trip: ResearchTripState | null;
  } = { rate: null, trip: null };
  const newMemories = (): Memories => ({
    trips: createTripMemory((trip) => {
      published.trip = trip;
    }),
    buys: createBuyMemory(),
    lenses: createLensMemory((rate) => {
      published.rate = rate;
    }),
    shapes: createShapeMemory(),
  });
  const memories = newMemories();
  const deps: TripDeps = {
    game: sim,
    save,
    memories,
    log: (level, msg) => logs.push(`${level}: ${msg}`),
    wait: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    keepFrame: async (why) => {
      keptFrames.push(why);
    },
    clearScreen: async () => {
      isMapOpen = false;
      return true;
    },
  };
  return {
    deps,
    state,
    published,
    logs,
    /** Why each Frame was kept. */
    keptFrames,
    saves,
    calls: fake.calls,
    /** Input sent to the game, looks left out. */
    input: () =>
      fake.calls.filter(({ op }) =>
        ["click", "clickWhenSeen", "hover", "scroll", "key"].includes(op)
      ),
    /** The panel does not read for a time. */
    blink: (ms: number) => {
      panelBackAt = clock + ms;
    },
    /** The app starts anew: the game and its last Save stay as they are. */
    appRestarted: () => {
      Object.assign(memories, newMemories());
    },
    /** The last Save was made with the character elsewhere. */
    saveSays: (change: Partial<SimState>) => {
      latest = { ...latest, save: saveOf({ ...state, ...change }) };
    },
  };
};
