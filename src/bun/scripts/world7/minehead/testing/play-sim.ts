// The game around a Minehead game: the world map, AUTO and the Save of the
// Research sim, and in the World 7 town the Minehead sim.

import { townOf, WORLDS } from "@/shared/world-map/maps";
import type { RawJson } from "@/types/raw-json";
import type { Whereabouts } from "@/types/whereabouts";
import type { Game, Target, Targets } from "../../../../game/game";
import { isTarget, namedTargets } from "../../../../game/game";
import { createSim as createWorldSim } from "../../research/testing/game-sim";
import { createMineheadSim, type SimOptions } from "./minehead-sim";

export const TOWN = townOf(7);
const MAP_TITLE_Y = 49;

export const createPlaySim = (
  options: SimOptions & {
    map: number;
    auto?: "on" | "off";
    whereabouts?: Partial<Whereabouts>;
  }
) => {
  const mine = createMineheadSim(options);
  mine.showTown();
  const world = createWorldSim(
    { map: options.map, auto: options.auto, rolls: 0, missing: [] },
    () => ({ data: {} }) as unknown as RawJson
  );
  const isInTown = () => world.state.map === TOWN;
  const inTown = async <T>(ask: () => Promise<T>, none: T): Promise<T> => {
    mine.token.throwIfCancelled();
    return isInTown() ? ask() : none;
  };

  /** A look at both; the town's own things show only there. */
  const look = async (target: Target | Targets) => {
    const seen: Record<string, unknown[]> = {};
    for (const [name, one] of Object.entries(namedTargets(target))) {
      const around = await world.deps.game.look(one);
      seen[name] =
        around.length > 0
          ? around
          : await inTown(() => mine.game.look(one), []);
    }
    return isTarget(target) ? seen.target : seen;
  };
  const NOTHING = { value: null, best: 99, nextBest: 99, nearest: 0 };
  const game: Game = {
    ...world.deps.game,
    look: look as Game["look"],
    waitFor: look as Game["waitFor"],
    readSlots: (request) =>
      inTown(() => mine.game.readSlots(request), {
        slots: request.positions.map(() => ({
          ...NOTHING,
          hsv: { h: 64, s: 84, v: 70 },
          bright: 0,
        })),
        timedOut: false,
      }),
    readText: (request) =>
      request.region.y === MAP_TITLE_Y
        ? world.deps.game.readText(request)
        : inTown(() => mine.game.readText(request), { text: "", places: [] }),
    classify: (request) =>
      request.regions.length === WORLDS
        ? world.deps.game.classify(request)
        : mine.game.classify(request),
    click: async (point, given) => {
      if (isInTown()) {
        const before = mine.shown();
        await mine.game.click(point, given);
        if (before !== "town") {
          return;
        }
      }
      await world.deps.game.click(point, given);
    },
  };
  const whereabouts = (): Whereabouts => ({
    currentMap: world.state.map,
    killsLeft: [],
    killsLeftOfAll: [],
    petParkOpen: true,
    owlPerchOpen: true,
    oasisOpen: true,
    equinoxOpen: true,
    holeOpen: true,
    riftOpen: true,
    carriesTeleportBane: false,
    isInForm: false,
    ...options.whereabouts,
  });
  return {
    mine,
    world,
    game,
    whereabouts,
    save: world.deps.save,
    wait: async (ms: number) => {
      await mine.wait(ms);
      await world.deps.wait(ms);
    },
    clearMap: world.deps.clearScreen,
  };
};
