import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import type { RawJson } from "../../../../types/raw-json";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { UnfinishedGameStands } from "../../_shared/unfinished-game";
import { createSim, type SimOptions, type SimState } from "./testing/game-sim";
import { runObservationTrip } from "./trip";

/** The Sample Save with the sim's map, rolls and Observations in it. */
const saveOf =
  (missing: readonly number[]) =>
  ({ map, rolls, found }: SimState): RawJson => {
    const research = JSON.parse(sampleSave.data.Research) as number[][];
    research[2] = research[2]!.map((_, o) =>
      missing.includes(o) && !found.includes(o) ? 0 : 1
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

const sim = (options: Partial<SimOptions> = {}) => {
  const all = { map: 305, rolls: 3, missing: [26], ...options };
  return createSim(all, saveOf(all.missing));
};

const clicksOn = (
  { calls }: ReturnType<typeof sim>,
  point: { x: number; y: number }
) =>
  calls.filter(
    (call) =>
      call.op === "click" &&
      call.point.x === point.x &&
      call.point.y === point.y
  ).length;

describe("a trip", () => {
  test("uses every roll and brings the character back with AUTO on", async () => {
    const run = sim();
    await runObservationTrip(run.deps);
    expect(run.state).toMatchObject({
      map: 305,
      auto: "on",
      rolls: 0,
      rolled: [26, 26, 26],
      teleportedTo: [311, 305],
    });
    expect(run.logs.at(-2)).toContain("no roll left today");
  });

  test("leaves AUTO off when it was off", async () => {
    const run = sim({ auto: "off" });
    await runObservationTrip(run.deps);
    expect(run.state).toMatchObject({ map: 305, auto: "off" });
  });

  test("has AUTO off whenever it rolls, and clicks the HP bars before each hover", async () => {
    const autoAtHover: string[] = [];
    const run = sim({
      onCall: (op, { auto }) => op === "hover" && autoAtHover.push(auto),
    });
    await runObservationTrip(run.deps);
    expect(new Set(autoAtHover)).toEqual(new Set(["off"]));
    const input = run.input();
    const hovers = input.flatMap(({ op }, i) => (op === "hover" ? [i] : []));
    expect(hovers.length).toBeGreaterThan(0);
    for (const i of hovers) {
      expect(input[i - 1]).toMatchObject({
        op: "click",
        point: { x: 280, y: 540 },
      });
    }
  });

  test("goes through the neighbour from which the sparkles are in view", async () => {
    const run = sim({ map: 300, missing: [28] });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([305, 315, 300]);
    expect(run.state.rolled).toEqual([28, 28, 28]);
  });

  test("leaves its own map and comes back when it stands on the sparkles' map", async () => {
    const run = sim({ map: 311 });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([300, 311]);
    expect(run.state.rolled).toHaveLength(3);
    expect(run.state.map).toBe(311);
  });

  test("goes to another world by its tab, clicked once", async () => {
    const run = sim({ missing: [27] });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([163, 305]);
    expect(clicksOn(run, { x: 38, y: 86 + 3 * 32 })).toBe(1);
  });

  test("uses a scroll of nothing when the game does not take the hover", async () => {
    const run = sim({ ignoresHover: true });
    await runObservationTrip(run.deps);
    expect(run.state.rolled).toHaveLength(3);
    expect(run.logs.join("\n")).toContain("not by the hover");
  });
});

describe("a roll that takes the panel away", () => {
  test("is a find once a Save says so, and the next Observation follows", async () => {
    const run = sim({ missing: [26, 27], outcomes: ["find", "miss", "miss"] });
    run.saves.push(60_000);
    await runObservationTrip(run.deps);
    // 27 earns more, so it is first.
    expect(run.state.found).toEqual([27]);
    expect(run.state.rolled).toEqual([27, 26, 26]);
    expect(run.logs.join("\n")).toContain("found Unblinking Eye, 2 rolls left");
    expect(run.state.map).toBe(305);
  });

  test("is seen before the next click too, when the panel goes that soon", async () => {
    for (const findShowsMs of [0, 700, 1300, 2500]) {
      const run = sim({
        missing: [26, 27],
        outcomes: ["miss", "find", "miss"],
        findShowsMs,
      });
      run.saves.push(60_000);
      await runObservationTrip(run.deps);
      expect(run.state.found).toEqual([27]);
      expect(run.state.rolled).toEqual([27, 27, 26]);
      expect(run.state).toMatchObject({ map: 305, auto: "on" });
      expect(run.logs.join("\n")).toContain("found Unblinking Eye, 1 rolls");
    }
  });

  test("the day's last roll can be a find: the log says so, and no Save is waited for", async () => {
    const run = sim({ rolls: 2, outcomes: ["miss", "find"] });
    const start = run.deps.now();
    await runObservationTrip(run.deps);
    expect(run.logs.join("\n")).toContain("may have found Coralcave Coral");
    expect(run.logs.join("\n")).not.toContain("missed");
    expect(run.state).toMatchObject({ rolls: 0, map: 305, auto: "on" });
    expect(run.deps.now() - start).toBeLessThan(60_000);
    const missed = sim({ rolls: 2 });
    await runObservationTrip(missed.deps);
    expect(missed.logs.join("\n")).not.toContain("may have found");
  });

  test("is a miss once a Save says so, and the trip goes there again for the rolls left", async () => {
    const run = sim({
      map: 300,
      missing: [28],
      outcomes: ["moved", "moved", "miss"],
    });
    run.saves.push(240_000, 160_000);
    await runObservationTrip(run.deps);
    expect(run.state).toMatchObject({
      rolls: 0,
      rolled: [28, 28, 28],
      teleportedTo: [305, 315, 305, 315, 305, 315, 300],
      map: 300,
      auto: "on",
    });
    const logs = run.logs.join("\n");
    expect(logs).toContain("the Save says the roll missed, 2 left");
    expect(logs).not.toContain("stopped counting");
    expect(logs).toContain("no roll left today");
  });

  test("a Save that does not count it yet is no answer", async () => {
    const run = sim({ missing: [26, 27], outcomes: ["find"], rolls: 2 });
    const { waitForNewer } = run.deps.save;
    let saves = 0;
    run.saves.push(1000, 1000);
    run.deps.save.waitForNewer = async (...args) => {
      const newer = await waitForNewer(...args);
      saves++;
      if (saves === 1) {
        run.saveSays({ rolls: 2, found: [] });
        return run.deps.save.latest();
      }
      return newer;
    };
    await runObservationTrip(run.deps);
    expect(saves).toBe(2);
    expect(run.state.rolled).toEqual([27, 26]);
  });

  test("with no Save to answer, no other roll is sent", async () => {
    const run = sim({ missing: [26, 27], outcomes: ["find"] });
    await runObservationTrip(run.deps);
    expect(run.state.rolled).toEqual([27]);
    expect(run.state.map).toBe(305);
    expect(run.logs.join("\n")).toContain("no other was sent");
  });
});

describe("a roll no Save has answered yet", () => {
  test("holds the next Run too, until a Save has", async () => {
    const run = sim({ missing: [26, 27], outcomes: ["find"] });
    await runObservationTrip(run.deps);
    const sent = run.input().length;
    await runObservationTrip(run.deps);
    expect(run.input()).toHaveLength(sent);
    expect(run.logs.at(-1)).toContain("no Save says yet");

    run.saves.push(1000);
    await runObservationTrip(run.deps);
    expect(run.state.rolled).toEqual([27, 26, 26]);
    expect(run.deps.memories.trips.trip(run.deps.now())).toEqual({
      notSeen: [],
      found: [27],
    });
  });

  test("holds the next Run after a stop as well", async () => {
    let isStopped = false;
    const run = sim({
      onCall: (op, { rolled }) => {
        if (op === "look" && rolled.length === 1 && !isStopped) {
          isStopped = true;
          throw new OperationCancelledError();
        }
      },
    });
    await expect(runObservationTrip(run.deps)).rejects.toBeInstanceOf(
      OperationCancelledError
    );
    await runObservationTrip(run.deps);
    expect(run.state.rolled).toHaveLength(1);
    expect(run.logs.at(-1)).toContain("no Save says yet");
  });
});

describe("the daily reset passing during a trip", () => {
  /** The Save expects it four seconds from the start. */
  const atReset = (options: Partial<SimOptions>) => {
    const run = sim(options);
    const saved = run.deps.save.latest()!;
    const data = {
      ...saved.save.data,
      TimeAway: {
        // The game's clock is far behind ours: it does not count.
        GlobalTime: run.deps.now() / 1000 - 5600,
        ShopRestock: 4,
      },
    };
    run.deps.save.latest = () =>
      ({ ...saved, save: { ...saved.save, data } }) as typeof saved;
    return run;
  };

  test("is counted from when a cached Save was built, not from its receipt", async () => {
    const run = sim({ hidden: [311] });
    const saved = run.deps.save.latest()!;
    const hour = 60 * 60_000;
    const TimeAway = { GlobalTime: 0, ShopRestock: 5 * 3600 };
    const cached = {
      ...saved,
      lastUpdated: saved.receivedAt - 4 * hour,
      save: { ...saved.save, data: { ...saved.save.data, TimeAway } },
    } as typeof saved;
    run.deps.save.latest = () => cached;
    await runObservationTrip(run.deps);
    const notSeen = (at: number) => run.deps.memories.trips.trip(at).notSeen;
    expect(notSeen(saved.receivedAt + 0.9 * hour)).toEqual([26]);
    expect(notSeen(saved.receivedAt + 1.1 * hour)).toEqual([]);
  });

  test("does not send the character out again once the panel says none is left", async () => {
    const run = atReset({});
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([311, 305]);
    expect(run.state).toMatchObject({ rolls: 0, map: 305, auto: "on" });
  });

  test("nor for sparkles that did not come into view", async () => {
    const run = atReset({ hidden: [311] });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([311, 305]);
  });
});

describe("switching AUTO", () => {
  const autoClicks = (run: ReturnType<typeof sim>) =>
    clicksOn(run, { x: 443, y: 540 });

  test("a change the button shows late gets no second click", async () => {
    for (const autoShowsMs of [0, 700, 1200, 1900]) {
      const run = sim({ autoShowsMs });
      await runObservationTrip(run.deps);
      expect(run.state).toMatchObject({ map: 305, auto: "on" });
      expect(autoClicks(run)).toBe(2); // off, and on again at home
    }
  });

  test("a click the game does not take is sent again", async () => {
    const run = sim({ lostAutoClicks: 2 });
    await runObservationTrip(run.deps);
    expect(run.state).toMatchObject({ rolls: 0, map: 305, auto: "on" });
    expect(autoClicks(run)).toBe(3 + 1);
  });

  test("three clicks that do not show end it by name, before it leaves", async () => {
    const run = sim({ lostAutoClicks: 3 });
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "AUTO could not be turned off: 3 clicks did not show"
    );
    expect(autoClicks(run)).toBe(3);
    expect(run.state).toMatchObject({ teleportedTo: [], auto: "on" });
  });

  test("the two seconds are by the clock, slow looks included", async () => {
    const run = sim({ lostAutoClicks: 3, lookMs: 500 });
    const start = run.deps.now();
    await expect(runObservationTrip(run.deps)).rejects.toThrow("3 clicks");
    expect(run.deps.now() - start).toBeLessThan(16_000);
  });

  test("AUTO that is right already gets no click", async () => {
    const run = sim({ auto: "off" });
    await runObservationTrip(run.deps);
    expect(autoClicks(run)).toBe(0);
  });
});

describe("clicks the game does not count", () => {
  test("one is sent again, three end the trip", async () => {
    const once = sim({ rolls: 1, outcomes: ["lost", "miss"] });
    await runObservationTrip(once.deps);
    expect(once.state.rolled).toHaveLength(1);

    const never = sim({ outcomes: ["lost", "lost", "lost"] });
    await runObservationTrip(never.deps);
    expect(never.state).toMatchObject({ rolls: 3, map: 305, auto: "on" });
    expect(never.logs.join("\n")).toContain("stopped counting");
  });

  test("the wait for the count is as long as its log says, however slow a look is", async () => {
    const givenUpAt: number[] = [];
    const run = sim({ outcomes: ["lost", "lost", "lost"], lookMs: 650 });
    const { log } = run.deps;
    run.deps.log = (level, msg) => {
      if (msg.includes("not counted after 4 s")) {
        givenUpAt.push(run.deps.now());
      }
      log(level, msg);
    };
    await runObservationTrip(run.deps);
    expect(givenUpAt).toHaveLength(3);
    // The wait, and the look before the click and one past the end.
    expect(givenUpAt[2]! - givenUpAt[1]!).toBeLessThan(4000 + 2 * 800);
  });
});

describe("sparkles that do not come into view", () => {
  test("cost no roll, name the map and are not tried again before the reset", async () => {
    const run = sim({ missing: [26, 27], hidden: [163] });
    await runObservationTrip(run.deps);
    expect(run.state.rolled).toEqual([26, 26, 26]);
    expect(run.logs.join("\n")).toContain(
      "Unblinking Eye did not come into view on Enclave of Eyes"
    );
    expect(run.deps.memories.trips.trip(run.deps.now()).notSeen).toEqual([27]);
    const day = 25 * 60 * 60_000;
    expect(run.deps.memories.trips.trip(run.deps.now() + day).notSeen).toEqual(
      []
    );
  });
});

describe("no trip", () => {
  const silent = async (run: ReturnType<typeof sim>): Promise<string> => {
    await runObservationTrip(run.deps);
    expect(run.input()).toEqual([]);
    return run.logs.at(-1)!;
  };

  test("sends no input and says why", async () => {
    expect(await silent(sim({ rolls: 0 }))).toContain("no roll left today");
    expect(await silent(sim({ missing: [] }))).toContain("is missing");
    expect(await silent(sim({ missing: [13] }))).toContain(
      "can be reached now"
    );
  });

  test("a second press after the last roll, though the Save is still old", async () => {
    const run = sim();
    await runObservationTrip(run.deps);
    const sent = run.input().length;
    run.saveSays({ rolls: 3 });
    await runObservationTrip(run.deps);
    expect(run.input()).toHaveLength(sent);
    expect(run.logs.at(-1)).toBe("info: no trip: no roll left today");
  });
});

describe("the map to come back to", () => {
  test("is confirmed on the world map; an old Save waits for a newer one", async () => {
    const run = sim();
    run.saveSays({ map: 304 });
    run.saves.push(60_000);
    await runObservationTrip(run.deps);
    expect(run.logs.join("\n")).toContain("the Save is old");
    expect(run.state.teleportedTo).toEqual([311, 305]);
  });

  test("without a newer Save there is no trip", async () => {
    const run = sim();
    run.saveSays({ map: 304 });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([]);
    expect(run.logs.at(-1)).toContain("not certain");
    expect(run.state.auto).toBe("on");
  });

  test("one without a point is announced before leaving", async () => {
    const run = sim({ map: 69 });
    await runObservationTrip(run.deps);
    const announced = run.logs.findIndex((line) =>
      line.includes("cannot bring the character back there")
    );
    const left = run.logs.findIndex((line) => line.includes("go to"));
    expect(announced).toBeGreaterThanOrEqual(0);
    expect(announced).toBeLessThan(left);
    expect(run.state).toMatchObject({ map: 300, auto: "on" });
  });
});

describe("a trip that does not end by itself", () => {
  const stopAfterArrival = (error: () => Error) => {
    let done = false;
    return sim({
      onCall: (op, { map }) => {
        if (op === "hover" && map === 311 && !done) {
          done = true;
          throw error();
        }
      },
    });
  };

  test("a stop sends nothing more and names the character's map", async () => {
    const run = stopAfterArrival(() => new OperationCancelledError());
    let sent = 0;
    const stop = runObservationTrip(run.deps).catch((error: unknown) => {
      sent = run.input().length;
      throw error;
    });
    await expect(stop).rejects.toBeInstanceOf(OperationCancelledError);
    expect(run.input()).toHaveLength(sent);
    expect(run.input().at(-1)).toMatchObject({ op: "click" });
    expect(run.state).toMatchObject({ map: 311, auto: "off" });
    expect(run.logs.at(-1)).toContain("on Coralcave Outskirts");
    expect(run.logs.at(-1)).toContain("its own map is Balloon Bay");
  });

  test("a failure brings the character back and still fails", async () => {
    const run = stopAfterArrival(() => new Error("the backend is gone"));
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "the backend is gone"
    );
    expect(run.state).toMatchObject({ map: 305, auto: "on" });
  });

  test("no teleport left ends it where it is", async () => {
    const run = sim({ teleports: 0 });
    await runObservationTrip(run.deps);
    expect(run.state).toMatchObject({ map: 305, auto: "on", rolled: [] });
    expect(run.logs.join("\n")).toContain("no teleport left");
  });

  test("no teleport left for the way home still turns AUTO back on", async () => {
    const run = sim({ teleports: 1 });
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "it is on Coralcave Outskirts, and AUTO is on again"
    );
    expect(run.state).toMatchObject({ map: 311, auto: "on" });
  });

  test("a stop before it has left says so", async () => {
    const run = sim({
      onCall: () => {
        throw new OperationCancelledError();
      },
    });
    await expect(runObservationTrip(run.deps)).rejects.toBeInstanceOf(
      OperationCancelledError
    );
    expect(run.logs.at(-1)).toContain("on Balloon Bay by the Save");
  });

  test("a point that takes no click is left out and TELEPORT never pressed for it", async () => {
    const run = sim({ missing: [26, 27], closed: [163] });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([311, 305]);
    expect(run.logs.join("\n")).toContain("Enclave of Eyes cannot be selected");
  });
});

describe("while an unfinished Minehead game stands", () => {
  test("a trip sends no input, AUTO included, whenever it is seen", async () => {
    // Before the first input, and on the way home
    for (const at of [1, 2, 4, 6]) {
      const run = sim();
      let cleared = 0;
      let before = -1;
      const deps = {
        ...run.deps,
        clearScreen: async () => {
          if (++cleared >= at) {
            before = before < 0 ? run.input().length : before;
            throw new UnfinishedGameStands(true);
          }
          return run.deps.clearScreen();
        },
      };
      await expect(runObservationTrip(deps)).rejects.toBeInstanceOf(
        UnfinishedGameStands
      );
      expect(run.input()).toHaveLength(before);
      expect(at > 1 || before === 0).toBe(true);
    }
  });
});
