import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { seenNow } from "../../../../shared/research/due-now";
import type { RawJson } from "../../../../types/raw-json";
import type { ResearchTripState } from "../../../../types/scripts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { SAVE_TRAVEL_MS } from "../../_shared/save-age";
import { UnfinishedGameStands } from "../../_shared/unfinished-game";
import { createTripMemory } from "./memory";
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
  test("uses every roll and leaves the character there with AUTO off", async () => {
    const run = sim();
    await runObservationTrip(run.deps);
    expect(run.state).toMatchObject({
      map: 311,
      auto: "off",
      rolls: 0,
      rolled: [26, 26, 26],
      teleportedTo: [311],
    });
    const said = run.logs.join("\n");
    expect(said).toContain("no roll left today");
    expect(said).toContain("AUTO was on: turned off");
  });

  test("says so when AUTO is off already", async () => {
    const run = sim({ auto: "off" });
    await runObservationTrip(run.deps);
    expect(run.state).toMatchObject({ map: 311, auto: "off" });
    expect(run.logs.join("\n")).toContain("AUTO is off already");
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
    expect(run.state.teleportedTo).toEqual([305, 315]);
    expect(run.state.rolled).toEqual([28, 28, 28]);
  });

  test("leaves the map and comes back when it stands on the sparkles' map", async () => {
    const run = sim({ map: 311 });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([300, 311]);
    expect(run.state.rolled).toHaveLength(3);
    expect(run.state.map).toBe(311);
  });

  test("goes to another world by its tab, clicked once", async () => {
    const run = sim({ missing: [27] });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([163]);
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
      expect(run.logs.join("\n")).toContain("found Unblinking Eye, 1 rolls");
    }
  });

  test("the day's last roll can be a find: the log says so, and no Save is waited for", async () => {
    const run = sim({ rolls: 2, outcomes: ["miss", "find"] });
    const start = run.deps.now();
    await runObservationTrip(run.deps);
    expect(run.logs.join("\n")).toContain("may have found Coralcave Coral");
    expect(run.logs.join("\n")).not.toContain("missed");
    expect(run.state).toMatchObject({ rolls: 0, map: 311, auto: "off" });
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
      teleportedTo: [305, 315, 305, 315, 305, 315],
      map: 315,
      auto: "off",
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
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "no other was sent"
    );
    expect(run.state.rolled).toEqual([27]);
  });
});

describe("a roll no Save has answered yet", () => {
  test("holds the next Run too, until a Save has", async () => {
    const run = sim({ missing: [26, 27], outcomes: ["find"] });
    await expect(runObservationTrip(run.deps)).rejects.toThrow("no Save said");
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
    expect(run.state.teleportedTo).toEqual([311]);
    expect(run.state).toMatchObject({ rolls: 0, map: 311, auto: "off" });
  });

  test("nor for sparkles that did not come into view", async () => {
    const run = atReset({ hidden: [311] });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([311]);
  });
});

describe("switching AUTO", () => {
  const autoClicks = (run: ReturnType<typeof sim>) =>
    clicksOn(run, { x: 443, y: 540 });

  test("a change the button shows late gets no second click", async () => {
    for (const autoShowsMs of [0, 700, 1200, 1900]) {
      const run = sim({ autoShowsMs });
      await runObservationTrip(run.deps);
      expect(run.state.auto).toBe("off");
      expect(autoClicks(run)).toBe(1);
    }
  });

  test("a click the game does not take is sent again", async () => {
    const run = sim({ lostAutoClicks: 2 });
    await runObservationTrip(run.deps);
    expect(run.state).toMatchObject({ rolls: 0, auto: "off" });
    expect(autoClicks(run)).toBe(3);
  });

  test("three clicks that do not show end it by name, before any roll", async () => {
    const run = sim({ lostAutoClicks: 3 });
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "AUTO could not be turned off: 3 clicks did not show"
    );
    expect(autoClicks(run)).toBe(3);
    expect(run.state).toMatchObject({
      teleportedTo: [311],
      auto: "on",
      rolled: [],
    });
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
    expect(never.state).toMatchObject({ rolls: 3, map: 311, auto: "off" });
    expect(never.logs.join("\n")).toContain("do not count");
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

describe("a later Run", () => {
  test("goes by its own Save, not by what an earlier one did not see", async () => {
    const run = sim({ missing: [27], hidden: [163] });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toHaveLength(1);
    expect(run.published.trip!.notSeen).toHaveLength(1);
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo.length).toBeGreaterThan(1);
    expect(run.published.trip!.notSeen).toHaveLength(1);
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

  test("after an earlier Run's rolls before a Save shows them", async () => {
    const run = sim();
    await runObservationTrip(run.deps);
    const sent = run.input().length;
    run.saveSays({ rolls: 3 });
    await runObservationTrip(run.deps);
    expect(run.input()).toHaveLength(sent);
    expect(run.logs.at(-1)).toContain("no newer Save came in 5 minutes");
    run.saveSays({ rolls: 0 });
    run.saves.push(60_000);
    await runObservationTrip(run.deps);
    expect(run.input()).toHaveLength(sent);
    expect(run.logs.at(-1)).toBe("info: no trip: no roll left today");
  });
});

test("after an app start no roll is repeated, though the Save still has them", async () => {
  const run = sim();
  await runObservationTrip(run.deps);
  expect(run.state.rolled).toHaveLength(3);
  run.appRestarted();
  run.saveSays({ rolls: 3 });
  await runObservationTrip(run.deps);
  expect(run.state.rolled).toHaveLength(3);
});

describe("where the character starts", () => {
  test("an old Save does not hold the trip: it starts from the town", async () => {
    const run = sim();
    run.saveSays({ map: 304 });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([300, 311]);
    expect(run.state.rolled).toHaveLength(3);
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
  });

  test("a failure leaves the character there and still fails", async () => {
    const run = stopAfterArrival(() => new Error("the backend is gone"));
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "the backend is gone"
    );
    expect(run.state).toMatchObject({ map: 311, auto: "off" });
  });

  test("no teleport left ends it where it is", async () => {
    const run = sim({ teleports: 0 });
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "no teleport left"
    );
    expect(run.state).toMatchObject({ map: 305, auto: "on", rolled: [] });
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
    expect(run.state.teleportedTo).toEqual([311]);
    expect(run.logs.join("\n")).toContain("Enclave of Eyes cannot be selected");
    // The alert does not name it again before the reset.
    const [one, ...others] = run.published.trip!.notSeen;
    expect(others).toEqual([]);
    expect(one!.observation).toBe(27);
    expect(one!.until).toBeGreaterThan(run.deps.now());
  });
});

describe("a Run that ends without a roll", () => {
  const nowhere = (run: ReturnType<typeof sim>) =>
    run.published.trip?.notSeen ?? [];
  /** Whether a Save of a time after the Run, with the character on a map,
   *  still has the Observations left out. */
  const leftOut = (run: ReturnType<typeof sim>, currentMap: number) =>
    seenNow(
      {
        rollsLeft: 3,
        receivedAt: run.deps.now() + 60_000,
        currentMap,
      },
      run.published.trip,
      run.deps.now() + 60_000
    ).notSeen;

  test("with no teleport left leaves out all it could go for, until the character is elsewhere", async () => {
    const run = sim({ teleports: 0, missing: [26, 27] });
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "no teleport left"
    );
    expect(
      nowhere(run)
        .map(({ observation }) => observation)
        .sort()
    ).toEqual([26, 27]);
    expect(leftOut(run, 305)).toHaveLength(2);
    expect(leftOut(run, 300)).toEqual([]);
  });

  test("with rolls that never count leaves that Observation out", async () => {
    const run = sim({ outcomes: ["lost", "lost", "lost"] });
    await runObservationTrip(run.deps);
    expect(run.logs.join("\n")).toContain("do not count");
    expect(leftOut(run, 311)).toEqual([26]);
    expect(leftOut(run, 300)).toEqual([]);
  });

  test("but with rolls that counted before leaves nothing out", async () => {
    const run = sim({ outcomes: ["miss", "lost", "lost", "lost"] });
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "stopped counting"
    );
    expect(run.state.rolled).toHaveLength(1);
    expect(nowhere(run)).toEqual([]);
  });

  test("on another map than it went to leaves that Observation out until the reset", async () => {
    let isBack = false;
    const run = sim({
      onCall: (op, state) => {
        if (op === "hover" && !isBack) {
          isBack = true;
          state.map = 305;
        }
      },
    });
    await runObservationTrip(run.deps);
    expect(run.logs.join("\n")).toContain("did not get to");
    expect(leftOut(run, 305)).toEqual([26]);
    expect(leftOut(run, 300)).toEqual([26]);
  });

  test("for a map on the way that cannot be selected leaves it out until the character is elsewhere", async () => {
    const run = sim({ map: 300, missing: [28], closed: [305] });
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo).toEqual([]);
    expect(leftOut(run, 300)).toEqual([28]);
    expect(leftOut(run, 251)).toEqual([]);
  });

  test("on a world map that does not read says so, and leaves nothing out", async () => {
    const run = sim({ missing: [26, 27] });
    const { readText } = run.deps.game;
    run.deps.game.readText = async (request, o) =>
      request.region.y === 49
        ? { text: "", places: [], frame: "one" }
        : readText(request, o);
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "the world map could not be read"
    );
    expect(run.state.teleportedTo).toEqual([]);
    expect(nowhere(run)).toEqual([]);
  });
});

describe("one Observation that never works", () => {
  // 27, on Enclave of Eyes, has the lower roll and goes first.
  test("does not keep the trip from the next, when its rolls never count", async () => {
    const run = sim({
      missing: [26, 27],
      outcomes: ["lost", "lost", "lost"],
    });
    await runObservationTrip(run.deps);
    expect(run.logs.join("\n")).toContain("do not count");
    expect(run.state.rolled).toEqual([26, 26, 26]);
  });

  test("nor when the character never gets there", async () => {
    const run = sim({
      missing: [26, 27],
      onCall: (_op, state) => {
        if (state.map === 163) {
          state.map = 305;
        }
      },
    });
    await runObservationTrip(run.deps);
    expect(run.logs.join("\n")).toContain("did not get to");
    expect(run.state.rolled).toEqual([26, 26, 26]);
  });

  test("goes last in the next Run of the day", async () => {
    let isStopped = false;
    const run = sim({
      missing: [26, 27],
      hidden: [163],
      onCall: (op, { map }) => {
        if (op === "hover" && map === 311 && !isStopped) {
          isStopped = true;
          throw new OperationCancelledError();
        }
      },
    });
    await expect(runObservationTrip(run.deps)).rejects.toBeInstanceOf(
      OperationCancelledError
    );
    expect(run.state.teleportedTo).toContain(163);
    const before = run.state.teleportedTo.length;
    await runObservationTrip(run.deps);
    expect(run.state.teleportedTo.slice(before)).not.toContain(163);
    expect(run.state.rolled).toEqual([26, 26, 26]);
  });
});

describe("a world map that does not read on arrival", () => {
  const unreadOn = (map: number, options: Partial<SimOptions>) => {
    const run = sim(options);
    const { readText } = run.deps.game;
    run.deps.game.readText = async (request, o) =>
      request.region.y === 49 && run.state.map === map
        ? { text: "", places: [], frame: "one" }
        : readText(request, o);
    return run;
  };

  test.each([
    ["at the sparkles", 163, { missing: [26, 27], hidden: [163] }],
    ["on the way", 305, { map: 300, missing: [28] }],
  ] as const)(
    "%s fails the Run and leaves nothing out",
    async (_, map, options) => {
      const run = unreadOn(map, options);
      await expect(runObservationTrip(run.deps)).rejects.toThrow(
        "the world map could not be read"
      );
      expect(run.state.teleportedTo).toEqual([map]);
      expect(run.published.trip?.notSeen ?? []).toEqual([]);
    }
  );
});

test("a mark that ended with the character elsewhere does not come back", () => {
  let told: ResearchTripState | null = null;
  const memory = createTripMemory((state) => (told = state));
  memory.belongsTo(2);
  const sawMap = (
    currentMap: number | null,
    receivedAt: number,
    character = 2
  ) => memory.sawMap({ character, currentMap, receivedAt });
  memory.didNotSee(26, 1000, 9e9, 305);
  memory.didNotSee(27, 1000, 9e9);
  const left = () => told!.notSeen.map(({ observation }) => observation);
  // Too soon to know, still there, no map known, and another character.
  sawMap(300, 1000 + SAVE_TRAVEL_MS);
  sawMap(305, 9e6);
  sawMap(null, 9e6);
  sawMap(300, 9e6, 1);
  expect(left()).toEqual([26, 27]);
  sawMap(300, 9e6);
  expect(left()).toEqual([27]);
});

describe("while an unfinished Minehead game stands", () => {
  test("a trip sends no input, AUTO included, whenever it is seen", async () => {
    // Before the first input, on the way, and at the end
    for (const at of [1, 2, 3]) {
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
