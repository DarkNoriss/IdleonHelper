// Research after the game froze under a Run (#457, #461): what it forgets, and
// the Save it waits for.

import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import type { RawJson } from "../../../../types/raw-json";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { createAfterRestart } from "../../_shared/away/after-restart";
import { beforeAuto, runResearchAuto } from "./auto";
import { createAutoSim, SMALL } from "./testing/auto-sim";
import { createSim, type SimState } from "./testing/game-sim";
import { runObservationTrip } from "./trip";

const MIN = 60_000;
const START = 305;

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

const setUp = () => {
  const sim = createSim(
    {
      map: START,
      rolls: 3,
      missing: [26],
    },
    saveOf
  );
  const { deps } = sim;
  const { lenses, shapes } = deps.memories;
  const after = createAfterRestart({
    memories: Object.values(deps.memories),
    latest: deps.save.latest,
  });
  /** One Run of the Queue item, as the Script does it. */
  const run = async (): Promise<"ended" | "played"> => {
    if (!(await after.hasNewSave(deps))) {
      return "ended";
    }
    await runObservationTrip(deps);
    return "played";
  };
  return { ...sim, lenses, shapes, run, restart: after.gameRestarted };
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

describe("Research Auto after a Game restart", () => {
  const setUpAuto = () => {
    const sim = createAutoSim({ points: 0, account: SMALL });
    const { deps, auto, saves } = sim;
    saves.push(...Array<number>(20).fill(MIN));
    const after = createAfterRestart({
      memories: Object.values(deps.memories),
      latest: deps.save.latest,
    });
    /** One Run of the Queue item, as the Script does it. */
    const run = async () => {
      const ended = await beforeAuto(deps, () => after.hasNewSave(deps));
      return ended ?? runResearchAuto(deps);
    };
    const cutOffInTown = async (): Promise<void> => {
      const { drag } = deps.game;
      deps.game.drag = async () => {
        deps.game.drag = drag;
        throw new OperationCancelledError();
      };
      await expect(run()).rejects.toBeInstanceOf(OperationCancelledError);
      expect(sim.character).toMatchObject({ map: 300, auto: "off" });
    };
    const restart = (): void => {
      sim.state.open = false;
      after.gameRestarted();
      auto.forgetGame();
    };
    return { ...sim, run, cutOffInTown, restart };
  };

  test("a cut-off Research Cycle is played anew from where the character is", async () => {
    const { cutOffInTown, restart, run, character, summaries } = setUpAuto();
    await cutOffInTown();
    restart();
    await run();
    expect(character).toMatchObject({ map: 300, auto: "off" });
    expect(character.teleportedTo).toEqual([300]);
    expect(summaries.at(-1)).toMatchObject({ ended: "done" });
    expect(summaries.at(-1)!.lensesMoved).toBeGreaterThan(0);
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
});
