import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { parseResearch } from "../../../../parsers/research";
import { parseWhereabouts } from "../../../../parsers/whereabouts";
import {
  researchDueNow,
  savedResearch,
  seenNow,
} from "../../../../shared/research/due-now";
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

/** A Run that took no roll and found nothing. */
const failing = async (
  run: ReturnType<typeof sim>,
  why: string
): Promise<void> => {
  await expect(runObservationTrip(run.deps)).rejects.toThrow(why);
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

  test("has AUTO off whenever it rolls, and clicks the HP bars before each hover, with the mouse there already", async () => {
    const autoAtHover: string[] = [];
    const run = sim({
      onCall: (op, { auto }) => op === "hover" && autoAtHover.push(auto),
    });
    await runObservationTrip(run.deps);
    expect(new Set(autoAtHover)).toEqual(new Set(["off"]));
    const input = run.input();
    const harmless = { x: 280, y: 540 };
    const presses = input.flatMap((call, i) =>
      call.op === "click" &&
      call.point.x === harmless.x &&
      call.point.y === harmless.y
        ? [i]
        : []
    );
    expect(presses.length).toBeGreaterThan(0);
    for (const i of presses) {
      expect(input[i - 1]).toMatchObject({ op: "hover", point: harmless });
    }
    // The game takes only the first move after a click (#394).
    const onSparkles = input.flatMap((call, i) =>
      call.op === "hover" && call.point.y < 500 ? [i] : []
    );
    expect(onSparkles.length).toBeGreaterThan(0);
    for (const i of onSparkles) {
      expect(input[i - 1]).toMatchObject({ op: "click", point: harmless });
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
    await failing(run, "no Save says yet");
    expect(run.input()).toHaveLength(sent);

    run.saves.push(1000);
    await runObservationTrip(run.deps);
    expect(run.state.rolled).toEqual([27, 26, 26]);
    expect(run.deps.memories.trips.trip(run.deps.now())).toEqual({
      notSeen: [],
      found: [27],
    });
  });

  test("that was a find is the earlier Run's work: one that then does nothing fails", async () => {
    const run = sim({
      missing: [26, 27],
      outcomes: ["find"],
      hidden: [311],
    });
    await expect(runObservationTrip(run.deps)).rejects.toThrow("no Save said");
    run.saves.push(1000);
    await failing(run, "given up until the daily reset: Coralcave Coral");
    expect(run.state.rolled).toEqual([27]);
    // It is a find all the same.
    expect(run.published.trip!.found).toEqual([27]);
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
    await failing(run, "no Save says yet");
    expect(run.state.rolled).toHaveLength(1);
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
    await failing(run, "Coralcave Coral");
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
    await failing(run, "Coralcave Coral");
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
    // Two of them are the three looks for a panel before the first click.
    expect(run.deps.now() - start).toBeLessThan(18_000);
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
    await failing(never, "given up until the daily reset: Coralcave Coral");
    expect(never.state).toMatchObject({ rolls: 3, map: 311, auto: "off" });
    expect(never.logs.join("\n")).toContain("do not count");
  });

  test("one that is counted late is a roll, also after the third click", async () => {
    const third = sim({
      outcomes: ["lost", "lost", "late"],
      countsAfterMs: 5000,
    });
    await runObservationTrip(third.deps);
    expect(third.state).toMatchObject({ rolls: 0, rolled: [26, 26, 26] });
    expect(third.logs.join("\n")).not.toContain("do not count");
    expect(third.published.trip!.notSeen).toEqual([]);

    // Between the wait for the second and the look before the third.
    for (let countsAfterMs = 3500; countsAfterMs < 6500; countsAfterMs += 150) {
      const run = sim({
        rolls: 2,
        outcomes: ["lost", "late", "lost", "miss"],
        countsAfterMs,
        lookMs: 300,
      });
      await runObservationTrip(run.deps);
      expect(run.state).toMatchObject({ rolls: 0, rolled: [26, 26] });
    }
  });

  test("a find that is counted late at the third click is one", async () => {
    const run = sim({
      rolls: 1,
      outcomes: ["lost", "lost", "late find"],
      countsAfterMs: 5000,
      findShowsMs: 5600,
    });
    run.saves.push(60_000);
    await runObservationTrip(run.deps);
    expect(run.state.found).toEqual([26]);
    expect(run.logs.join("\n")).not.toContain("do not count");
  });

  test("a panel that does not read at the third one hides no late count", async () => {
    const run = sim({ outcomes: ["lost", "late"], countsAfterMs: 4300 });
    const { log } = run.deps;
    let notCounted = 0;
    run.deps.log = (level, msg) => {
      log(level, msg);
      if (msg.includes("not counted") && ++notCounted === 2) {
        run.blink(1);
      }
    };
    await runObservationTrip(run.deps);
    expect(notCounted).toBe(2);
    expect(run.state).toMatchObject({ rolls: 0, rolled: [26, 26, 26] });
  });

  test("three that take the panel away and are not taken end the trip too", async () => {
    const gone = Array.from({ length: 8 }, () => "gone" as const);
    const never = sim({ outcomes: [...gone] });
    never.saves.push(...gone.map(() => 330_000));
    await failing(never, "given up until the daily reset: Coralcave Coral");
    expect(never.logs.join("\n")).toContain("do not count");
    expect(never.saves).toHaveLength(5);
    expect(never.state.rolled).toEqual([]);

    const after = sim({ outcomes: ["miss", ...gone] });
    after.saves.push(...gone.map(() => 330_000));
    await failing(after, "stopped counting");
    expect(after.saves).toHaveLength(5);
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
    await failing(run, "Coralcave Coral");
    expect(givenUpAt).toHaveLength(3);
    // The wait, and the look before the click and one past the end.
    expect(givenUpAt[2]! - givenUpAt[1]!).toBeLessThan(4000 + 2 * 800);
  });
});

/** A Run whose Saves from now on hold what `next` says, and its roll clicks. */
const withSaves = (
  run: ReturnType<typeof sim>,
  next: () => { left: unknown; reset: number },
  firstReset = 5000
) => {
  const saying = (
    snapshot: NonNullable<ReturnType<typeof run.deps.save.latest>>,
    { left, reset }: { left: unknown; reset: number }
  ) => {
    const { data } = snapshot.save as unknown as {
      data: Record<string, unknown>;
    };
    const research = JSON.parse(data.Research as string) as unknown[][];
    research[7]![2] = left;
    return {
      ...snapshot,
      save: {
        ...snapshot.save,
        data: {
          ...data,
          Research: JSON.stringify(research),
          TimeAway: { GlobalTime: 0, ShopRestock: reset },
        },
      },
    } as unknown as typeof snapshot;
  };
  const { save, memories } = run.deps;
  const first = saying(save.latest()!, {
    left: run.state.rolls,
    reset: firstReset,
  });
  const { waitForNewer } = save;
  save.latest = () => first;
  save.waitForNewer = async (...args) => {
    run.saves.push(330_000);
    const newer = await waitForNewer(...args);
    return newer && saying(newer, next());
  };
  const clicks = new Set<unknown>();
  const { rollSent } = memories.trips;
  memories.trips.rollSent = (roll) => {
    clicks.add(roll);
    if (clicks.size > 60) {
      throw new Error("clicks without end");
    }
    rollSent(roll);
  };
  return clicks;
};

describe("a Save that does not prove a roll", () => {
  const gone = () => Array.from({ length: 100 }, () => "gone" as const);

  test.each([
    ["has no count", { left: null, reset: 4000 }, "is not known"],
    ["comes after a reset", { left: 8, reset: 80_000 }, "is not known"],
    // Our clock can be past the reset while the game's is not.
    ["has as many", { left: 3, reset: 10 }, "did not take the roll"],
  ])("because it %s ends after three clicks", async (_, says, words) => {
    const run = sim({ outcomes: gone() });
    const clicks = withSaves(run, () => says, 100);
    await failing(run, "given up until the daily reset: Coralcave Coral");
    expect(clicks.size).toBe(3);
    const logs = run.logs.join("\n");
    expect(logs).toContain(words);
    expect(logs).toContain("do not count");
    expect(logs).not.toContain("the roll missed");
    expect(run.published.trip!.notSeen).toHaveLength(1);
  });

  test("nor when the panel goes on with the count from before it", async () => {
    const run = sim({ outcomes: gone() });
    const clicks = withSaves(run, () => ({ left: 2, reset: 4000 }));
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "stopped counting"
    );
    expect(clicks.size).toBe(3);
  });

  test("a count that goes up is no roll", async () => {
    const run = sim({ outcomes: gone().map(() => "lost" as const) });
    const clicks = withSaves(run, () => ({ left: 3, reset: 4000 }));
    const { click } = run.deps.game;
    run.deps.game.click = async (point, o) => {
      const before = clicks.size;
      await click(point, o);
      // Every look after a roll click has one more.
      if (before > 0 && point.y < 500) {
        run.state.rolls++;
      }
    };
    await failing(run, "given up until the daily reset: Coralcave Coral");
    expect(clicks.size).toBe(3);
    expect(run.logs.join("\n")).toMatch(
      /the rolls left went up from \d+ to \d+/
    );
  });
});

describe("the most clicks that a trip can send", () => {
  /** The same numbers every time. */
  const numbers = (seed: number) => {
    let last = seed;
    return (below: number): number => {
      last = (last * 48_271) % 2_147_483_647;
      return last % below;
    };
  };

  /** Each roll click shows one roll less at first, then as many as before. */
  const downAndUp = (missing: number[], savedRolls: number) => {
    const run = sim({
      missing,
      outcomes: Array.from({ length: 200 }, () => "lost" as const),
    });
    const { rolls } = run.state;
    run.state.rolls = savedRolls;
    const clicks = withSaves(run, () => ({ left: 3, reset: 4000 }));
    run.state.rolls = rolls;
    const { readText } = run.deps.game;
    let seen = 0;
    run.deps.game.readText = async (request, o) => {
      const read = await readText(request, o);
      if (clicks.size === seen || read.text !== "ROLLSLEFT:3") {
        return read;
      }
      seen = clicks.size;
      return { ...read, text: "ROLLSLEFT:2" };
    };
    return { run, clicks };
  };

  test("a panel that counts down and up again gets no more than its rolls and three", async () => {
    const { run, clicks } = downAndUp([26], 3);
    await runObservationTrip(run.deps);
    expect(clicks.size).toBe(6);
    expect(run.logs.join("\n")).toContain(
      "clicked 6 times with 3 rolls left: stop; rolls are left for the next Run"
    );
    expect(run.logs.join("\n")).not.toContain("given up");
    expect(run.published.trip!.notSeen).toEqual([]);
  });

  /** The rolls are set anew right after the first one. */
  const withReset = (options: Partial<SimOptions> = {}) => {
    const run = sim({ rolls: 2, ...options });
    const { log } = run.deps;
    run.deps.log = (level, msg) => {
      if (msg.startsWith("roll 1 for")) {
        run.state.rolls = 8;
      }
      log(level, msg);
    };
    return run;
  };

  // The click before a hover is not counted, so it must take no roll (#803).
  test.each([
    ["takes each move", {}],
    ["goes by the move before the last one", { movesLate: true }],
    ["takes only the first move after a click", { oneMoveAClick: true }],
    ["takes no move but a scroll's", { ignoresHover: true }],
    ["shows a find elsewhere", { missing: [26, 27], rolls: 3 }],
  ])(
    "gives as many rolls as counted clicks when a reset passes and the game %s",
    async (_, options) => {
      const run = withReset(options);
      const clicks = withSaves(run, () => ({ left: 3, reset: 4000 }));
      await runObservationTrip(run.deps);
      expect(clicks.size).toBeGreaterThan(3);
      expect(run.state.rolled).toHaveLength(clicks.size);
    }
  );

  test("one that never lets go of the sparkles gets no click on the way to another map", async () => {
    // Rolls are left at the first, and the mouse cannot be moved off it.
    const run = sim({
      missing: [26, 27],
      ignoresHover: true,
      outcomes: ["lost", "lost", "lost", "lost"],
    });
    const clicks = withSaves(run, () => ({ left: 3, reset: 4000 }));
    const { click, scroll } = run.deps.game;
    run.deps.game.scroll = async (point, ...rest) => {
      if (point.y < 500) {
        await scroll(point, ...rest);
      }
    };
    run.deps.game.click = async (point, o) => {
      // Nor does the one click that is to free it.
      if (clicks.size < 4) {
        await click(point, o);
      }
    };
    await failing(run, "the panel stays in view with the mouse moved off");
    // Three that were lost, and the one that was to free the mouse.
    expect(clicks.size).toBe(4);
    expect(run.state.rolled).toEqual([]);
    expect(run.state.teleportedTo).toEqual([163]);
    expect(run.published.trip!.notSeen).toHaveLength(1);
  });

  // Observation 27 is tried first. Its panel is in view, but no line of it.
  test.each([
    ["takes each move", {}, []],
    ["takes no move but a scroll's", { ignoresHover: true }, []],
    // Only a click frees the mouse, and it is counted: it may roll.
    ["takes only the first move after a click", { oneMoveAClick: true }, [27]],
  ])(
    "a panel that does not read leaves out its Observation alone, when the game %s",
    async (_, options, freed) => {
      const run = sim({ missing: [26, 27], ...options });
      const clicks = withSaves(run, () => ({ left: 2, reset: 4000 }));
      const { readText } = run.deps.game;
      run.deps.game.readText = async (request, o) => {
        const read = await readText(request, o);
        return read.text === "OBSERVATION#28" ? { ...read, text: "" } : read;
      };
      await runObservationTrip(run.deps);
      expect(run.state.teleportedTo).toEqual([163, 311]);
      expect(run.state.rolled.slice(0, freed.length)).toEqual(freed);
      expect(run.state.rolled.slice(freed.length)).toEqual(
        Array.from({ length: 3 - freed.length }, () => 26)
      );
      expect(clicks.size).toBe(3);
      expect(
        run.published.trip!.notSeen.map(({ observation }) => observation)
      ).toEqual([27]);
    }
  );

  test.each([
    ["ended by itself", false],
    ["was stopped after a roll", true],
  ])(
    "a Run after the reset takes no roll uncounted where one that %s left the mouse",
    async (_, isStopped) => {
      let stops = isStopped;
      const run = sim({
        oneMoveAClick: true,
        onCall: (op, { rolled }) => {
          if (stops && op === "look" && rolled.length === 1) {
            stops = false;
            throw new OperationCancelledError();
          }
        },
      });
      await runObservationTrip(run.deps).catch(() => {});
      const before = run.state.rolled.length;
      expect(before).toBe(isStopped ? 1 : 3);
      run.state.rolls = 4;
      run.appRestarted();
      run.saveSays({});
      const clicks = withSaves(run, () => ({ left: 4, reset: 4000 }));
      await runObservationTrip(run.deps);
      expect(run.state.rolled).toHaveLength(before + clicks.size);
      expect(run.state.rolls).toBe(0);
    }
  );

  test("a panel that is out of view for one look gets no click that is no roll", async () => {
    // The mouse stays on the sparkles, and the second look sees no panel.
    const run = withReset({ ignoresHover: true });
    const clicks = withSaves(run, () => ({ left: 3, reset: 4000 }));
    const { look, hover } = run.deps.game;
    let looks = 0;
    run.deps.game.hover = async (point) => {
      looks = 0;
      await hover(point);
    };
    run.deps.game.look = (async (target: never, o?: never) => {
      const seen = await look(target, o);
      const isPanel = JSON.stringify(target).includes("observation_panel");
      return isPanel && ++looks % 3 === 1 ? [] : seen;
    }) as typeof look;
    await runObservationTrip(run.deps).catch(() => {});
    expect(clicks.size).toBeGreaterThan(0);
    expect(run.state.rolled).toHaveLength(clicks.size);
  });

  test("the clicks that are no roll have a cap of their own", async () => {
    // 27 is not in view, so the end names it.
    const run = sim({ rolls: 9, missing: [26, 27], hidden: [163] });
    const clicks = withSaves(run, () => ({ left: 9, reset: 4000 }));
    // The sparkles answer only right of the arrival's point, the last place
    // tried, and the look before each roll reads another count, two times.
    const { hover, scroll, readText } = run.deps.game;
    const away = { x: 1, y: 1 };
    let tries = 0;
    run.deps.game.hover = async (point) => {
      if (point.y > 500) {
        return hover(point);
      }
      tries = (tries + 1) % 5;
      await hover(tries === 0 ? { x: point.x - 40, y: point.y } : away);
    };
    run.deps.game.scroll = (_, ...rest) => scroll(away, ...rest);
    let reads = -1;
    let lastClicks = 0;
    run.deps.game.readText = async (request, o) => {
      const read = await readText(request, o);
      if (!read.text.startsWith("ROLLSLEFT")) {
        return read;
      }
      if (clicks.size > lastClicks) {
        lastClicks = clicks.size;
        reads = -1;
      }
      return ++reads === 1 || reads === 3
        ? { ...read, text: "ROLLSLEFT:99" }
        : read;
    };
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      /clicked 90 times beside the sparkles.*given up until the daily reset: Unblinking Eye/
    );
    // Six for each of nine rolls, and three for each Observation.
    expect(clicksOn(run, { x: 280, y: 540 })).toBe(90);
    expect(run.state.rolled).toHaveLength(clicks.size);
  });

  test("leaves the Observation due when a daily reset passes during the trip", async () => {
    const run = withReset();
    await runObservationTrip(run.deps);
    const { rolls } = run.state;
    expect(rolls).toBeGreaterThan(0);
    expect(run.logs.join("\n")).toContain(
      `clicked 5 times with ${rolls} rolls left: stop; rolls are left for the next Run`
    );

    run.saves.push(330_000);
    const { save, receivedAt } = (await run.deps.save.waitForNewer(
      run.deps.now(),
      { timeoutMs: 400_000 }
    ))!;
    const saved = savedResearch(
      parseResearch(save)!,
      parseWhereabouts(save),
      receivedAt
    );
    const seen = seenNow(saved, run.published.trip, run.deps.now());
    expect(researchDueNow(saved, "pending", seen, null).observations).toEqual({
      due: true,
      why: { kind: "trip", rolls, observations: [26] },
    });
  });

  test("one arrival ends by the panel's rolls, and the trip by its own at the start", async () => {
    const { run, clicks } = downAndUp([26, 27], 5);
    await runObservationTrip(run.deps);
    const logs = run.logs.join("\n");
    expect(logs).toContain("clicked 6 times with 3 rolls left: stop");
    expect(logs).toContain("clicked 11 times with 3 rolls left: stop");
    expect(clicks.size).toBe(11);
    expect(run.published.trip!.notSeen).toEqual([]);
  });

  test("holds whatever the panel and the Saves say", async () => {
    let most = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const pick = numbers(seed);
      const outcomes = Array.from(
        { length: 300 },
        () => (["gone", "lost", "lost"] as const)[pick(3)]!
      );
      const run = sim({ missing: [26, 27], outcomes });
      const clicks = withSaves(run, () => ({
        left: [null, "x", 0, 1, 2, 3, 9][pick(7)],
        reset: pick(80_000),
      }));
      const { readText } = run.deps.game;
      run.deps.game.readText = async (request, o) => {
        const read = await readText(request, o);
        return read.text.startsWith("ROLLSLEFT")
          ? { ...read, text: `ROLLSLEFT:${1 + pick(3)}` }
          : read;
      };
      let ended = "completed";
      await runObservationTrip(run.deps).catch((error: Error) => {
        ended = error.message;
      });
      expect(ended).not.toContain("without end");
      most = Math.max(most, clicks.size);
      // At most 3 on the panel at the start, and 3 for each Observation.
      expect(clicks.size).toBeLessThanOrEqual(3 + 3 * 2);
    }
    expect(most).toBeGreaterThan(3);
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
    await failing(run, "Unblinking Eye");
    expect(run.state.teleportedTo).toHaveLength(1);
    expect(run.published.trip!.notSeen).toHaveLength(1);
    await failing(run, "Unblinking Eye");
    expect(run.state.teleportedTo.length).toBeGreaterThan(1);
    expect(run.published.trip!.notSeen).toHaveLength(1);
  });
});

describe("a sign-out while a Run goes on", () => {
  test("leaves nothing of it in the memory, and the Run goes by what it saw", async () => {
    const run = sim({ missing: [26, 27], outcomes: ["find"], hidden: [311] });
    run.saves.push(1000);
    const { trips } = run.deps.memories;
    const { log } = run.deps;
    let after = 0;
    run.deps.log = (level, msg) => {
      if (msg.startsWith("roll 1 for")) {
        trips.signedOut();
        after = run.logs.length;
      }
      log(level, msg);
    };
    await runObservationTrip(run.deps);
    // It found one and gave the other up, all after the sign-out.
    expect(run.logs.slice(after).join("\n")).toContain("found Unblinking Eye");
    expect(run.logs.join()).toContain("given up until the daily reset");
    expect(run.state.teleportedTo).toEqual([163, 311]);
    expect(run.published.trip).toEqual({ rolls: null, notSeen: [], found: [] });
    expect(trips.openRoll()).toBeNull();
    expect(trips.sentAt()).toBe(0);
  });

  test("does not hold for the next Run", async () => {
    const run = sim({ outcomes: ["lost", "lost", "lost"] });
    run.deps.memories.trips.signedOut();
    await failing(run, "Coralcave Coral");
    expect(run.published.trip!.notSeen).toHaveLength(1);
    expect(run.deps.memories.trips.sentAt()).toBeGreaterThan(0);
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
    await failing(run, "no newer Save came in 5 minutes");
    expect(run.input()).toHaveLength(sent);
    run.saveSays({ rolls: 0 });
    run.saves.push(60_000);
    await runObservationTrip(run.deps);
    expect(run.input()).toHaveLength(sent);
    expect(run.logs.at(-1)).toBe("info: no trip: no roll left today");
  });

  test("by a Save that says no roll is left ends the alert too, however soon it came", async () => {
    const run = sim({ outcomes: ["miss", "lost", "lost", "lost"] });
    await failing(run, "stopped counting");
    // The player used the other two, and the Save came a minute later.
    run.state.rolls = 0;
    run.saves.push(60_000);
    const { receivedAt } = (await run.deps.save.waitForNewer(0, {
      timeoutMs: 60_000,
    }))!;
    const left = () =>
      seenNow(
        { saved: null, rollsLeft: 0, receivedAt },
        run.published.trip,
        run.deps.now()
      ).rollsLeft;
    expect(left()).toBe(2);
    await runObservationTrip(run.deps);
    expect(run.logs.at(-1)).toBe("info: no trip: no roll left today");
    expect(left()).toBe(0);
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
  /** What the alert leaves out by a Save from a time after the Run. */
  const leftOut = (run: ReturnType<typeof sim>, later = 60_000) =>
    seenNow(
      { saved: null, rollsLeft: 3, receivedAt: run.deps.now() + later },
      run.published.trip,
      run.deps.now() + later
    ).notSeen;

  test("with no teleport left leaves out all it could go for, until the reset", async () => {
    const run = sim({ teleports: 0, missing: [26, 27] });
    await expect(runObservationTrip(run.deps)).rejects.toThrow(
      "no teleport left"
    );
    expect(
      nowhere(run)
        .map(({ observation }) => observation)
        .sort()
    ).toEqual([26, 27]);
    expect(leftOut(run)).toHaveLength(2);
    expect(leftOut(run, 25 * 60 * 60_000)).toEqual([]);
  });

  test("with rolls that never count leaves that Observation out", async () => {
    const run = sim({ outcomes: ["lost", "lost", "lost"] });
    await failing(run, "Coralcave Coral");
    expect(run.logs.join("\n")).toContain("do not count");
    expect(leftOut(run)).toEqual([26]);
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
    await failing(run, "Coralcave Coral");
    expect(run.logs.join("\n")).toContain("did not get to");
    expect(leftOut(run)).toEqual([26]);
  });

  test("for a map on the way that cannot be selected leaves it out", async () => {
    const run = sim({ map: 300, missing: [28], closed: [305] });
    await failing(run, "Monster Decoy");
    expect(run.state.teleportedTo).toEqual([]);
    expect(leftOut(run)).toEqual([28]);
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

describe("Observations that never work", () => {
  test("two in a row end the Run as failed, and no later Save brings them back", async () => {
    const run = sim({
      missing: [26, 27, 28],
      outcomes: Array.from({ length: 12 }, () => "lost" as const),
    });
    const names = "Unblinking Eye, Coralcave Coral";
    await failing(run, `given up until the daily reset: ${names}`);
    // The third would only cost more teleports.
    expect(run.state.teleportedTo).toEqual([163, 311]);
    const leftOut = () =>
      seenNow(
        { saved: null, rollsLeft: 3, receivedAt: run.deps.now() },
        run.published.trip,
        run.deps.now()
      ).notSeen;
    expect(leftOut()).toEqual([27, 26]);
    // The Save has the character on the last map, away from the first.
    run.saves.push(60_000);
    await run.deps.save.waitForNewer(0, { timeoutMs: 60_000 });
    expect(leftOut()).toEqual([27, 26]);
    // By hand: 28 first, which nobody tried, then one of the others.
    await failing(run, "Monster Decoy, Unblinking Eye");
    expect([...leftOut()].sort()).toEqual([26, 27, 28]);
    expect(run.logs.join("\n")).not.toContain("is missing");
  });

  test.each([
    ["sparkles that did not come into view", { hidden: [163] }],
    ["a map that cannot be selected", { closed: [163] }],
  ] as const)(
    "two with %s between them are not in a row",
    async (_, between) => {
      const lost = Array.from({ length: 6 }, () => "lost" as const);
      const run = sim({ missing: [1, 26, 27, 28], outcomes: lost, ...between });
      await runObservationTrip(run.deps);
      expect(run.state.rolled).toEqual([28, 28, 28]);
      const gaveUp = run.published.trip!.notSeen;
      expect(gaveUp.map(({ observation }) => observation)).toEqual([1, 27, 26]);
    }
  );

  test("one after a roll was taken ends it completed, and says what was given up", async () => {
    const run = sim({
      missing: [26, 27],
      outcomes: ["find"],
      hidden: [311],
    });
    run.saves.push(60_000);
    await runObservationTrip(run.deps);
    const logs = run.logs.join("\n");
    expect(logs).toContain("given up until the daily reset: Coralcave Coral");
    expect(logs).not.toContain("is missing");
  });

  /** Thrown back to Balloon Bay from a map, once. */
  const thrownFrom = (map: number, options: Partial<SimOptions>) => {
    let isBack = false;
    return sim({
      ...options,
      onCall: (op, state) => {
        if (op === "hover" && state.map === map && !isBack) {
          isBack = true;
          state.map = 305;
        }
      },
    });
  };

  test("one in the town is no reason to think that it stands there", async () => {
    const run = thrownFrom(300, { map: 311, missing: [1, 26] });
    await runObservationTrip(run.deps);
    expect(run.logs.join("\n")).toContain("did not get to");
    expect(run.state.teleportedTo.slice(-2)).toEqual([300, 311]);
    expect(run.state.rolled).toEqual([26, 26, 26]);
  });

  test("with no teleport to a known map after one the Run fails", async () => {
    const run = thrownFrom(163, { missing: [26, 27], teleports: 1 });
    await failing(run, "TELEPORT did not take the character");
    expect(run.state.rolled).toEqual([]);
    expect(run.published.trip!.notSeen).toHaveLength(2);
    expect(run.logs.at(-1)).not.toContain("Enclave of Eyes");
  });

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
