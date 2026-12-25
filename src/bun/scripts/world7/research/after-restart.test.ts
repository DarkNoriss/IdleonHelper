// Research after the game froze under a Run (#457, #461): what it forgets, the
// Save it waits for, and the way home of a Run that was cut off on a trip.

import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import type { RawJson } from "../../../../types/raw-json";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import type { WayHome } from "../../_shared/away/way-home";
import { createAfterRestart } from "./after-restart";
import { beforeAuto, runResearchAuto } from "./auto";
import { createAutoSim, SMALL } from "./testing/auto-sim";
import { createSim, type SimState } from "./testing/game-sim";
import { runObservationTrip } from "./trip";

const MIN = 60_000;
const ITEM = "item-1";
/** The character's own map, and the one of the Observation missing. */
const HOME = 305;
const AWAY = 311;

const saveOf = ({ map, rolls, found }: SimState): RawJson => {
  const research = JSON.parse(sampleSave.data.Research) as number[][];
  research[2] = research[2]!.map((_, o) =>
    o === 26 && !found.includes(o) ? 0 : 1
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

const setUp = (auto: "on" | "off" = "on") => {
  let cutOnArrival = false;
  const sim = createSim(
    {
      map: HOME,
      rolls: 3,
      missing: [26],
      auto,
      onCall: (op, { map }) => {
        if (cutOnArrival && op === "hover" && map === AWAY) {
          cutOnArrival = false;
          throw new OperationCancelledError();
        }
      },
    },
    saveOf
  );
  const { deps, state } = sim;
  const queue = [{ itemId: ITEM }];
  const { lenses, shapes } = deps.memories;
  const after = createAfterRestart({
    memories: Object.values(deps.memories),
    latest: deps.save.latest,
    queue: () => queue,
    log: deps.log,
  });
  /** One Run of the Queue item, as the Script does it. */
  const run = async (): Promise<"ended" | "played"> => {
    const before = await after.beforeMode(ITEM, deps);
    if (before === null) {
      return "ended";
    }
    await runObservationTrip({ ...deps, ...before });
    return "played";
  };
  /** The game freezes on the trip's map; the engine cuts the Run off. */
  const cutOffAway = async (startsOver = true): Promise<void> => {
    cutOnArrival = true;
    await expect(run()).rejects.toBeInstanceOf(OperationCancelledError);
    expect(state.map).toBe(AWAY);
    after.cutOff(ITEM, startsOver);
  };
  /** Back on the map of the last Local save, with AUTO off (#461). */
  const restart = (character: "same" | "other" | "unknown" = "same"): void => {
    state.auto = "off";
    after.gameRestarted();
    after.characterBack(character);
  };
  return { ...sim, after, queue, lenses, shapes, run, cutOffAway, restart };
};

describe("after a Game restart Research forgets", () => {
  test("rolls, finds, an open roll and sparkles not seen", () => {
    const { deps, restart } = setUp();
    const memory = deps.memories.trips;
    const now = deps.now();
    memory.sawRolls(1, now, now + 60 * MIN);
    memory.foundOne(26, now);
    memory.didNotSee(27, now, now + 60 * MIN);
    memory.rollSent({ observation: 26, before: 1, sentAt: now });
    restart();
    expect(memory.openRoll()).toBeNull();
    expect(memory.trip(now)).toEqual({ notSeen: [], found: [] });
    expect(memory.rollsLeft({ left: 3, receivedAt: now - 1 }, now)).toBe(3);
  });

  test("where the Lenses and shapes are, but not the layout left to place", () => {
    const { deps, lenses, shapes, restart } = setUp();
    const now = deps.now();
    lenses.startsOn(2, [], now);
    lenses.dragged(2, [], now, false);
    const places = [{ x: 1, y: 2 }];
    shapes.startsOn(2, places, now);
    shapes.moved(2, { shapes: [], owners: [], offeredAgain: [] }, now, false);
    restart();
    expect(lenses.lenses(2, { lenses: [], builtAt: 0 }).sure).toBe(true);
    expect(lenses.undone(2, now)).toEqual([]);
    expect(shapes.layout(2, { shapes: [], squares: [], builtAt: 0 }).sure).toBe(
      true
    );
    expect(shapes.undone(2, now)).toEqual(places);
  });
});

describe("the Save of the restarted game", () => {
  test("is waited for before anything is done", async () => {
    const { restart, run, saves, deps, state, input } = setUp();
    restart();
    saves.push(4 * MIN);
    const start = deps.now();
    const sent: number[] = [];
    const { waitForNewer } = deps.save;
    deps.save.waitForNewer = (...args) => {
      sent.push(input().length);
      return waitForNewer(...args);
    };
    expect(await run()).toBe("played");
    expect(sent[0]).toBe(0);
    expect(deps.now() - start).toBeGreaterThanOrEqual(4 * MIN);
    expect(state.rolled).toHaveLength(3);
  });

  test("never comes: the Run ends after 6 minutes with no input", async () => {
    const { restart, run, deps, input, logs } = setUp();
    restart();
    const start = deps.now();
    expect(await run()).toBe("ended");
    expect(deps.now() - start).toBe(6 * MIN);
    expect(input()).toEqual([]);
    expect(logs.at(-1)).toContain("nothing done: no Save");
    // The next Run needs it just as much.
    expect(await run()).toBe("ended");
  });

  test("is not one built again from the old data, nor one from the cache", async () => {
    const { restart, run, deps } = setUp();
    const old = deps.save.latest()!;
    restart();
    const again = { ...old, receivedAt: old.receivedAt + 1 };
    const cached = {
      ...again,
      save: { ...old.save, data: {} } as unknown as RawJson,
      fromCache: true,
    };
    const come = [again, cached, null];
    deps.save.waitForNewer = async () => come.shift() ?? null;
    expect(await run()).toBe("ended");
    expect(come).toEqual([]);
  });

  test("is asked for once: later Runs start at once", async () => {
    const { restart, run, saves, deps } = setUp();
    restart();
    saves.push(MIN);
    await run();
    const start = deps.now();
    expect(await run()).toBe("played");
    expect(deps.now()).toBe(start);
  });
});

describe("the way home of a Run that was cut off", () => {
  test.each(["on", "off"] as const)(
    "brings the character home with AUTO %s, also when nothing else is due",
    async (auto) => {
      const { cutOffAway, restart, after, run, saves, state } = setUp(auto);
      await cutOffAway();
      expect(after.keepsWayHome()).toBe(true);
      restart();
      state.rolls = 0;
      saves.push(MIN);
      expect(await run()).toBe("played");
      expect(state).toMatchObject({ map: HOME, auto, rolled: [] });
      expect(after.keepsWayHome()).toBe(false);
    }
  );

  test("the mode then goes on from there, though the Save has the trip's map", async () => {
    const { cutOffAway, restart, run, saves, state, deps } = setUp();
    await cutOffAway();
    restart();
    saves.push(MIN);
    const start = deps.now();
    await run();
    expect(state).toMatchObject({ map: HOME, auto: "on", rolls: 0 });
    expect(state.teleportedTo).toEqual([AWAY, HOME, AWAY, HOME]);
    // No second wait for a Save that shows the map.
    expect(deps.now() - start).toBeLessThan(3 * MIN);
  });

  test("after a mere stall the character is brought home with no wait, and nothing is forgotten", async () => {
    const { cutOffAway, after, run, state, deps } = setUp();
    await cutOffAway();
    deps.memories.trips.foundOne(26, deps.now());
    after.characterBack("same");
    await run();
    expect(state).toMatchObject({ map: HOME, auto: "on", rolled: [] });
  });

  test("is kept over a second cut, and dropped by a player's stop", async () => {
    const { cutOffAway, restart, after, run, deps } = setUp();
    const stopWaiting = async () => {
      deps.save.waitForNewer = () =>
        Promise.reject(new OperationCancelledError());
      restart();
      await expect(run()).rejects.toBeInstanceOf(OperationCancelledError);
    };
    await cutOffAway();
    await stopWaiting();
    after.cutOff(ITEM, true);
    expect(after.keepsWayHome()).toBe(true);
    await stopWaiting();
    expect(after.keepsWayHome()).toBe(false);
  });

  test("is not kept when the item does not run again", async () => {
    const stopped = setUp();
    await stopped.cutOffAway(false);
    expect(stopped.after.keepsWayHome()).toBe(false);
    const removed = setUp();
    await removed.cutOffAway();
    removed.queue.length = 0;
    expect(removed.after.keepsWayHome()).toBe(false);
  });

  test("is dropped with another character, and the log names the map", async () => {
    const { cutOffAway, restart, after, logs } = setUp();
    await cutOffAway();
    restart("other");
    expect(after.keepsWayHome()).toBe(false);
    expect(logs.at(-1)).toContain("goes on with another character");
    expect(logs.at(-1)).toContain("left on Coralcave Outskirts");
    expect(logs.at(-1)).toContain("its own map is Balloon Bay");
  });

  test("with a character nobody compared, a new Save has to name the same one", async () => {
    const { after, run, saves, state, logs } = setUp();
    const way: WayHome = {
      character: 7,
      map: HOME,
      end: HOME,
      auto: "on",
      place: () => "a map",
    };
    // Another character's way, cut off in an earlier Run of the item.
    const before = await after.beforeMode(ITEM, setUp().deps);
    before!.wayHome!.leaves(way);
    after.cutOff(ITEM, true);
    after.characterBack("unknown");
    state.map = AWAY;
    state.rolls = 0;
    saves.push(MIN);
    await run();
    expect(saves).toEqual([]);
    expect(state.teleportedTo).toEqual([]);
    expect(logs.join("\n")).toContain("another character is in play");
  });
});

describe("Research Auto after a Game restart", () => {
  const setUpAuto = () => {
    const sim = createAutoSim({ points: 0, account: SMALL });
    const { deps, auto, saves } = sim;
    saves.push(...Array<number>(20).fill(MIN));
    const after = createAfterRestart({
      memories: Object.values(deps.memories),
      latest: deps.save.latest,
      queue: () => [{ itemId: ITEM }],
      log: deps.log,
    });
    /** One Run of the Queue item, as the Script does it. */
    const run = async () => {
      const start = await beforeAuto(
        { ...deps, keepWayHome: () => after.cutOff(ITEM, true) },
        () => after.beforeMode(ITEM, deps)
      );
      return "before" in start
        ? runResearchAuto({ ...deps, ...start.before })
        : start;
    };
    const cutOffInTown = async (): Promise<void> => {
      const { drag } = deps.game;
      deps.game.drag = async () => {
        deps.game.drag = drag;
        throw new OperationCancelledError();
      };
      await expect(run()).rejects.toBeInstanceOf(OperationCancelledError);
      after.cutOff(ITEM, true);
      expect(sim.character).toMatchObject({ map: 300, auto: "off" });
    };
    const restart = (): void => {
      sim.state.open = false;
      after.gameRestarted();
      auto.forgetGame();
      after.characterBack("same");
    };
    return { ...sim, after, run, cutOffInTown, restart };
  };

  test("a cut-off Research Cycle comes home first and is played anew", async () => {
    const { cutOffInTown, restart, run, character, summaries, auto, after } =
      setUpAuto();
    await cutOffInTown();
    restart();
    await run();
    expect(character).toMatchObject({ map: 251, auto: "on" });
    expect(character.teleportedTo).toEqual([300, 251, 300, 251]);
    expect(summaries.at(-1)).toMatchObject({ ended: "done" });
    expect(summaries.at(-1)!.lensesMoved).toBeGreaterThan(0);
    expect(auto.state()!.leftFrom).toBeNull();
    expect(after.keepsWayHome()).toBe(false);
  });

  test("after a mere stall the Research screen is closed before the way home, also when Escape does not", async () => {
    const { cutOffInTown, run, deps, state, character, after } = setUpAuto();
    state.ignoresEscape = true;
    await cutOffInTown();
    after.characterBack("same");
    expect(state.open).toBe(true);
    const openAtMap: boolean[] = [];
    const { clickWhenSeen } = deps.game;
    deps.game.clickWhenSeen = async (...args) => {
      openAtMap.push(state.open);
      return clickWhenSeen(...args);
    };
    await run();
    expect(openAtMap[0]).toBe(false);
    expect(openAtMap).not.toContain(true);
    expect(character).toMatchObject({ map: 251, auto: "on" });
  });

  test("moves the game lost are made again, though the day's plan was carried out", async () => {
    const { restart, run, state, where, summaries } = setUpAuto();
    const { lenses, grid } = structuredClone(state);
    await run();
    const placed = where();
    Object.assign(state, { lenses, grid });
    restart();
    await run();
    expect(where()).toEqual(placed);
    expect(summaries).toHaveLength(2);
  });

  test("with no Save of the restarted game it looks again, and sends nothing", async () => {
    const { restart, run, saves, input, deps, auto } = setUpAuto();
    restart();
    saves.length = 0;
    const { nextRunAt, work } = await run();
    expect(nextRunAt - deps.now()).toBe(5 * MIN);
    expect(work).toEqual({
      kind: "failed",
      why: "no Save came since the game is back",
      mayTryAgain: true,
    });
    expect(input()).toEqual([]);
    expect(auto.state()).toMatchObject({
      running: null,
      nextLookAt: nextRunAt,
    });
  });

  test("a way home that fails is kept for the next Run", async () => {
    const { cutOffInTown, restart, run, deps, character, after, auto } =
      setUpAuto();
    await cutOffInTown();
    restart();
    const { clickWhenSeen } = deps.game;
    deps.game.clickWhenSeen = async () => {
      throw new Error("the backend is gone");
    };
    const { nextRunAt, work } = await run();
    expect(nextRunAt - deps.now()).toBe(5 * MIN);
    expect(work).toMatchObject({ kind: "failed", mayTryAgain: true });
    expect(auto.state()!.failure).not.toBeNull();
    expect(after.keepsWayHome()).toBe(true);
    deps.game.clickWhenSeen = clickWhenSeen;
    await run();
    expect(character).toMatchObject({ map: 251, auto: "on" });
  });
});
