// AUTO over a Game restart, from the freeze to the work (#780): the restart
// turns it on again (#461), and the Run that starts over puts it off before it
// does anything (ADR 0111). The Freeze sim has the process, the picture and
// AUTO; the Research sim has the world map, the sparkles and the Save.

import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import sampleSave from "../../../docs/game-data/sample-save.json";
import type { RawJson } from "../../types/raw-json";
import { type Game, namedTargets } from "../game/game";
import type { RunSave } from "../save/run-save";
import { createAfterRestart } from "../scripts/_shared/away/after-restart";
import type { ScriptContext } from "../scripts/define-script";
import {
  createSim,
  type SimState,
} from "../scripts/world7/research/testing/game-sim";
import { runObservationTrip } from "../scripts/world7/research/trip";
import { type CancellationToken, delay } from "../utils/cancellation-token";
import { checkGameSims, createGameSim } from "./testing/game-sim";
import { createSimQueue, type SimQueue } from "./testing/sim-queue";

const SEC = 1000;
const MIN = 60 * SEC;
const START = 305;
const OBSERVATION = 26;
const ITS_MAP = 311;

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

let open: SimQueue | null = null;

beforeEach(() => {
  // Where the Research sim's own clock begins.
  jest.useFakeTimers({ now: 1_800_000_000_000 });
});
afterEach(async () => {
  open?.close();
  open = null;
  await advance(MIN);
  jest.useRealTimers();
  checkGameSims();
});

const saveOf = ({ map, rolls, found }: SimState): RawJson => {
  const research = JSON.parse(sampleSave.data.Research) as number[][];
  research[2] = research[2]!.map((_, o) =>
    o === OBSERVATION && !found.includes(o) ? 0 : 1
  );
  research[7]![2] = rolls;
  return {
    ...sampleSave,
    data: {
      ...sampleSave.data,
      Research: JSON.stringify(research),
      CurrentMap_2: map,
    },
  } as unknown as RawJson;
};

const setUp = () => {
  const sim = createGameSim({ auto: "on" });
  const world = createSim(
    { map: START, rolls: 3, missing: [OBSERVATION] },
    saveOf
  );
  /** What happened, in order; the same thing twice in a row is told once. */
  const events: string[] = [];
  const happened = (event: string): void => {
    if (events.at(-1) !== event) {
      events.push(event);
    }
  };
  let isFrozen = false;
  /** The game freezes once, as the first Run opens the world map. */
  let hasFrozen = false;
  const freeze = (): void => {
    isFrozen = hasFrozen = true;
    happened(`the game freezes with AUTO ${sim.auto()}`);
    sim.freeze();
  };

  /** The Research sim's clock goes on to the time it is. */
  const keepTime = () => world.deps.wait(Date.now() - world.deps.now());

  /** One Game of both sims: every call goes to the Freeze sim first, which
   *  refuses what is forbidden. A Frozen game does nothing with input. */
  const gameOf = (freezeGame: Game): Game => {
    const inWorld = world.deps.game;
    const input = async (send: (game: Game) => Promise<unknown>) => {
      await keepTime();
      if (isFrozen) {
        return;
      }
      const { map } = world.state;
      const rolled = world.state.rolled.length;
      await send(inWorld);
      if (world.state.map !== map) {
        happened(`on map ${world.state.map}`);
      }
      if (world.state.rolled.length > rolled) {
        happened(`rolls with AUTO ${sim.auto()}`);
      }
    };
    return {
      ...freezeGame,
      look: (async (target: never, options?: never) => {
        const seen = await freezeGame.look(target, options);
        const images = Object.values(namedTargets(target)) as {
          image: string;
        }[];
        if (images.some(({ image }) => image.startsWith("ui/auto/"))) {
          happened(`sees AUTO ${sim.auto()}`);
          return seen;
        }
        await keepTime();
        return inWorld.look(target, options);
      }) as Game["look"],
      classify: async (request) => {
        await freezeGame.classify(request);
        return inWorld.classify(request);
      },
      readText: async (request, options) => {
        await freezeGame.readText(request, options);
        await keepTime();
        return inWorld.readText(request, options);
      },
      click: async (point, options) => {
        await freezeGame.click(point, options);
        if (sim.inputs.at(-1)?.on === "auto") {
          happened("clicks AUTO");
          return;
        }
        await input((game) => game.click(point, options));
      },
      clickWhenSeen: async (target, options) => {
        if (!hasFrozen) {
          freeze();
        }
        const seen = await freezeGame.clickWhenSeen(target, options);
        await input((game) => game.clickWhenSeen(target, options));
        return seen;
      },
      hover: async (point) => {
        await freezeGame.hover(point);
        happened(`hovers with AUTO ${sim.auto()}`);
        await input((game) => game.hover(point));
      },
      scroll: async (...args) => {
        await freezeGame.scroll(...args);
        await input((game) => game.scroll(...args));
      },
    };
  };

  /** The Research sim's Saves, which come in the time of the test. */
  const saveFor = (token: CancellationToken): RunSave => ({
    latest: world.deps.save.latest,
    waitForNewer: async (...args) => {
      await keepTime();
      const newer = await world.deps.save.waitForNewer(...args);
      await delay(world.deps.now() - Date.now(), token);
      return newer;
    },
  });

  const after = createAfterRestart({
    memories: Object.values(world.deps.memories),
    latest: world.deps.save.latest,
  });
  /** Research as its Script puts it together, in the mode that walks. */
  const queue = createSimQueue(sim, {
    research: {
      recurring: false,
      startsOver: () => true,
      onGameRestarted: () => {
        isFrozen = false;
        happened(`the game is back with AUTO ${sim.auto()}`);
        after.gameRestarted();
        world.saves.push(MIN);
      },
      run: async ({ game, token }: ScriptContext<unknown[]>) => {
        happened("a Run starts");
        const deps = {
          ...world.deps,
          game: gameOf(game),
          save: saveFor(token),
          wait: (ms: number) => delay(ms, token),
          now: Date.now,
        };
        await after.needNewSave(deps);
        await runObservationTrip(deps);
      },
    },
  });
  open = queue;
  queue.restart.setSwitch(true);
  return { sim, world, queue, events };
};

test("a Run cut off with AUTO on starts over, and has AUTO off and seen as off before it works", async () => {
  const { sim, world, queue, events } = setUp();
  queue.enqueue("research");
  for (let s = 0; queue.ends.length < 3 && s < 20 * 60; s++) {
    await advance(SEC);
  }

  expect(queue.ends.map(({ id, outcome }) => [id, outcome])).toEqual([
    ["research", "cancelled"],
    ["game-restart", "completed"],
    ["research", "completed"],
  ]);
  expect(events).toEqual([
    "a Run starts",
    "the game freezes with AUTO on",
    "the game is back with AUTO on",
    "a Run starts",
    `on map ${ITS_MAP}`,
    "sees AUTO on",
    "clicks AUTO",
    "sees AUTO off",
    "hovers with AUTO off",
    "rolls with AUTO off",
    "hovers with AUTO off",
  ]);
  expect(world.state.rolled).toHaveLength(3);
  // The restart's click, then the Run's: nothing turns it on after that.
  expect(sim.inputs.filter(({ on }) => on === "auto")).toHaveLength(2);
  expect(sim.auto()).toBe("off");
});
