import { describe, expect, it } from "bun:test";
import { parseWhereabouts } from "@/parsers/whereabouts";
import type { ResearchData } from "@/types/research";
import type { KillsLeft, Whereabouts } from "@/types/whereabouts";
import sampleSave from "../../../docs/game-data/sample-save.json";
import { GAME_MAPS } from "../world-map/maps";
import { canReach, openWorlds } from "../world-map/reach";
import { ARRIVALS, LEFT_TO_THE_PLAYER } from "./arrivals";
import { OBSERVATIONS } from "./tables";
import { RESEARCH } from "./testing/known-account";
import {
  missingOnes,
  noTripReason,
  characterOf,
  reachOf,
  type TripMemory,
  wayTo,
} from "./trip";

/** The known account: on map 300, every world and its own way open. */
const TRAVEL = parseWhereabouts(sampleSave)!;
const NOTHING: TripMemory = { notSeen: [], found: [] };

/** The kills left with some portals changed: `{ "310.0": 5 }`. */
const withKills = (kills: KillsLeft, changes: Record<string, number>) => {
  const copy = kills.map((portals) => [...portals]);
  for (const [portal, left] of Object.entries(changes)) {
    const [map, number] = portal.split(".").map(Number) as [number, number];
    (copy[map] ??= [])[number] = left;
  }
  return copy;
};

const closed = (...portals: string[]): Whereabouts => ({
  ...TRAVEL,
  killsLeft: withKills(
    TRAVEL.killsLeft,
    Object.fromEntries(portals.map((portal) => [portal, 5]))
  ),
});

/** The known Research with other Observations missing. */
const missing = (
  observations: readonly number[],
  level = 68
): ResearchData => ({
  ...RESEARCH,
  accountLevel: { ...RESEARCH.accountLevel!, level },
  observations: RESEARCH.observations.map((one, o) => ({
    ...one,
    found: !observations.includes(o),
  })),
});

const order = (...args: Parameters<typeof missingOnes>) =>
  missingOnes(...args).map(({ observation }) => observation);

describe("which Observations a trip can go for", () => {
  const research = missing([13, 26, 27, 28, 33], 90);
  const reach = (whereabouts: Whereabouts | null) =>
    [...reachOf(research, whereabouts)].sort(([a], [b]) => a - b);

  it("those with an open way; the ones left to the player never", () => {
    expect(reach(closed("310.0"))).toEqual([
      [13, false],
      [26, false],
      [27, true],
      [28, true],
      [33, false],
    ]);
  });

  it("is not known while the Save does not say where the character is", () => {
    const player = [
      [13, false],
      [33, false],
    ] as [number, boolean][];
    expect(reach(null)).toEqual(player);
    expect(reach({ ...TRAVEL, currentMap: null })).toEqual(player);
  });

  it("none in a form, or with the item a teleport kills by", () => {
    for (const no of [{ isInForm: true }, { carriesTeleportBane: true }]) {
      const all = reach({ ...TRAVEL, ...no });
      expect(all).toHaveLength(5);
      expect(all.every(([, can]) => !can)).toBe(true);
    }
  });
});

describe("which maps can be reached", () => {
  it("those behind a portal whose kills are done", () => {
    expect(canReach(TRAVEL, 311)).toBe(true);
    expect(canReach(closed("310.0"), 311)).toBe(false);
  });

  it("a portal the Save has no number for is open, as in the game", () => {
    const kills = TRAVEL.killsLeft.map((portals, map) =>
      map === 310 ? [] : portals
    );
    expect(canReach({ ...TRAVEL, killsLeft: kills }, 311)).toBe(true);
  });

  it("any one of several portals is enough", () => {
    expect(canReach(closed("307.0"), 310)).toBe(true);
    expect(canReach(closed("307.0", "310.1"), 310)).toBe(false);
  });

  it("some portals also need more characters to have done them", () => {
    const all = (done: number): KillsLeft[] =>
      Array.from({ length: 11 }, (_, c) =>
        withKills(TRAVEL.killsLeft, { "311.0": c < done ? 0 : 5 })
      );
    const reach = (done: number) =>
      canReach({ ...TRAVEL, killsLeftOfAll: all(done) }, 312);
    expect(reach(5)).toBe(false);
    expect(reach(6)).toBe(true);
  });

  it("none in a world whose tab is not open", () => {
    const noWorld7 = closed("250.0");
    expect(openWorlds(TRAVEL)).toBe(7);
    expect(openWorlds(noWorld7)).toBe(6);
    expect(canReach(noWorld7, 300)).toBe(false);
    expect(canReach(noWorld7, 163)).toBe(true);
  });

  it("The Oasis and The Rift by their own means", () => {
    expect(canReach(TRAVEL, 73)).toBe(false);
    expect(canReach({ ...TRAVEL, oasisOpen: true }, 73)).toBe(true);
    expect(canReach(TRAVEL, 166)).toBe(false);
    expect(canReach({ ...TRAVEL, riftOpen: true }, 166)).toBe(true);
  });
});

describe("the way that brings the sparkles into view", () => {
  it("straight there when they are in view on arrival", () => {
    expect(wayTo(TRAVEL, 26, 300)).toEqual({
      stop: null,
      map: 311,
      at: { x: 798, y: 261 },
      walk: null,
    });
    // From the map before it the camera stops elsewhere.
    expect(wayTo(TRAVEL, 26, 310)?.at).toEqual({ x: 798, y: 187 });
  });

  it("through a neighbour when only its portal shows them", () => {
    expect(wayTo(TRAVEL, 28, 300)).toMatchObject({ stop: 305, map: 315 });
    expect(wayTo(TRAVEL, 28, 305)?.stop).toBeNull();
    expect(wayTo(closed("304.0"), 28, 300)).toBeNull();
  });

  it("through a town from a neighbour that hides them, or from the map itself", () => {
    expect(wayTo(TRAVEL, 26, 312)?.stop).toBe(300);
    expect(wayTo(TRAVEL, 26, 311)?.stop).toBe(300);
    // The town is itself the map: another world's.
    expect(wayTo(TRAVEL, 1, 300)?.stop).toBe(200);
  });

  it("by walking on the one map that needs it", () => {
    const walked = [...ARRIVALS].filter(([, { inView }]) =>
      inView.some(({ walk }) => walk)
    );
    expect(walked.map(([o]) => o)).toEqual([4]);
    expect(wayTo(TRAVEL, 4, 163)?.walk).not.toBeNull();
    expect(wayTo(TRAVEL, 4, 300)?.stop).toBe(250);
  });

  it("is in the table for every Observation but the player's", () => {
    const known = [...ARRIVALS.keys(), ...LEFT_TO_THE_PLAYER.keys()];
    expect(known.sort((a, b) => a - b)).toEqual(OBSERVATIONS.map((_, o) => o));
  });

  // The panel is 84 px above the sparkles and 91 px to the right at most.
  it("leaves the whole panel in the Game window", () => {
    for (const { inView } of ARRIVALS.values()) {
      for (const { at } of inView) {
        expect(at.y - 84).toBeGreaterThanOrEqual(32);
        expect(at.x + 91).toBeLessThanOrEqual(960);
        expect(at.y).toBeLessThan(505);
      }
    }
  });

  it("stops only at maps the world map can teleport to", () => {
    for (const [o, { inView }] of ARRIVALS) {
      const maps = inView.flatMap(({ from }) => (from === null ? [] : [from]));
      const isOnlyWay = !inView.some(({ from }) => from === null);
      expect(GAME_MAPS.get(OBSERVATIONS[o]!.map)?.point).not.toBeNull();
      if (isOnlyWay) {
        expect(maps.some((map) => GAME_MAPS.get(map)?.point)).toBe(true);
      }
    }
  });
});

describe("the order", () => {
  it("is the lowest roll first, then the one that adds more Research EXP", () => {
    expect(order(missing([26, 27, 28]), TRAVEL, NOTHING)).toEqual([27, 26, 28]);
    // 24 to 27 all need a 100.
    expect(order(missing([24, 25, 26, 27, 5]), TRAVEL, NOTHING)[0]).toBe(5);
  });

  it("holds only what the level opens and is not found", () => {
    expect(order(missing([3, 28], 8), TRAVEL, NOTHING)).toEqual([3]);
    expect(
      order(missing([26, 27]), TRAVEL, { notSeen: [], found: [27] })
    ).toEqual([26]);
  });
});

describe("one no trip can go for", () => {
  const why = (
    observation: number,
    whereabouts: Whereabouts | null = TRAVEL,
    memory = NOTHING
  ) =>
    missingOnes(missing([observation], 100), whereabouts, memory)[0]?.notOnTrip;

  it("says why", () => {
    expect(why(13)).toBe("portal");
    expect(why(17)).toBe("portal");
    expect(why(33)).toBe("panel");
    expect(why(26, closed("310.0"))).toBe("closed");
    expect(why(26, null)).toBe("closed");
    expect(why(28, closed("304.0"))).toBe("no-way");
    expect(why(26, TRAVEL, { notSeen: [26], found: [] })).toBe("not-seen");
    expect(why(26)).toBeNull();
  });
});

describe("no trip at all", () => {
  const reason = (
    research: ResearchData,
    whereabouts: Whereabouts | null = TRAVEL,
    rolls: number | null = 3
  ) =>
    noTripReason(
      characterOf(research, whereabouts),
      missingOnes(research, whereabouts, NOTHING),
      rolls
    );

  it("has one reason", () => {
    const one = missing([26]);
    expect(reason(one)).toBeNull();
    expect(reason(one, TRAVEL, 0)).toBe("no-rolls");
    expect(reason(one, TRAVEL, null)).toBe("rolls-unknown");
    expect(reason(missing([]))).toBe("nothing-missing");
    expect(reason(missing([13]))).toBe("no-map");
    expect(reason(one, null)).toBe("map-unknown");
    expect(reason(one, { ...TRAVEL, currentMap: null })).toBe("map-unknown");
    expect(reason(one, { ...TRAVEL, carriesTeleportBane: true })).toBe(
      "teleport-bane"
    );
    expect(reason({ ...one, accountLevel: null })).toBe("level-unknown");
  });
});
