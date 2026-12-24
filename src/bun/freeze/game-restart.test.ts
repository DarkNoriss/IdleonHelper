// The Game restart (#460, #495) on the game sim, with the app's Queue around
// it: the real limits on the fake clock (ADR 0043). The sim fails a test by
// itself at every forbidden step of #481: see `testing/game-sim.ts`.

import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { BlockedQueue } from "../../shared/freeze";
import type { ScriptContext } from "../scripts/define-script";
import { createWayHomes } from "../scripts/world7/research/way-home";
import { createCancellationToken, delay } from "../utils/cancellation-token";
import { clearLogs, getLogs } from "../utils/logger";
import { waitForClose } from "./finish-close";
import {
  checkGameSims,
  createGameSim,
  type GameSim,
  SIM_NAMES,
  type SimOptions,
} from "./testing/game-sim";
import { createSimQueue, type SimQueue } from "./testing/sim-queue";

const SEC = 1000;
const MIN = 60 * SEC;
/** The limit of the sim's save and the resize, with some to spare. */
const PROVEN_BY = 5 * MIN;
/** Longer than a restart takes in which nothing goes wrong. */
const RESTARTED_BY = 2 * MIN;
/** A look with its second Frame, and one that waits 5 s for the bar. */
const LOOKED = 8 * SEC;

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

/** Goes on in small steps until it is so; fails when it takes too long. */
const until = async (isSo: () => boolean, withinMs = 20 * MIN) => {
  const end = Date.now() + withinMs;
  while (!isSo()) {
    if (Date.now() >= end) {
      throw new Error("it did not come to that");
    }
    await advance(100);
  }
};

const busy = async ({ game, token }: ScriptContext<unknown[]>) => {
  for (;;) {
    await game.look({ image: "nowhere" });
    await game.click({ x: 1, y: 1 });
    await delay(SEC, token);
  }
};

const said = (part: string): number =>
  getLogs().filter(({ message }) => message.includes(part)).length;

const open: SimQueue[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: 1_700_000_000_000 });
  clearLogs();
});
afterEach(async () => {
  for (const queue of open.splice(0)) {
    queue.close();
  }
  await advance(MIN);
  await new Promise<void>((resolve) => setImmediate(resolve));
  jest.useRealTimers();
  checkGameSims();
});

/** A Queue with one Run on a game that freezes; the proof is not there yet. */
const freezing = async (options: SimOptions = {}, isOn = true) => {
  const sim = createGameSim(options);
  const queue = createSimQueue(sim, {
    busy: { recurring: false, startsOver: () => true, run: busy },
    once: { recurring: false, run: busy },
    idle: {
      recurring: false,
      run: ({ token }: ScriptContext<unknown[]>) => delay(60 * MIN, token),
    },
    next: { recurring: false, startsOver: () => true, run: busy },
  });
  open.push(queue);
  queue.restart.setSwitch(isOn);
  const begin = async (id = "busy") => {
    const item = queue.enqueue(id);
    await advance(5 * SEC);
    sim.freeze();
    return item;
  };
  const reason = () => (queue.activity() as BlockedQueue | null)?.reason;
  const step = () => {
    const activity = queue.activity();
    return activity?.kind === "restarting" ? activity.step : null;
  };
  return { sim, queue, begin, reason, step };
};

type Freezing = Awaited<ReturnType<typeof freezing>>;

/** The same with the switch on and the restart under way. */
const restarting = async (options: SimOptions = {}, id = "busy") => {
  const all = await freezing(options);
  const item = await all.begin(id);
  await until(() => all.queue.published.includes("restarting"));
  return { ...all, item };
};

/** A restart in which something happens just as the backend is asked to close. */
const restartingUntilClose = async (change: (all: Freezing) => void) => {
  const all: Freezing = await freezing({
    onAsk: (op) => {
      if (op === "closeGame") {
        change(all);
      }
    },
  });
  await all.begin();
  await until(() => all.queue.published.includes("restarting"));
  return all;
};

const plays = (sim: GameSim) => sim.inputs.filter((i) => i.on === "play");
const picks = (sim: GameSim) =>
  sim.inputs.filter((i) => i.on?.startsWith("place"));

describe("a proven Frozen game with the switch on", () => {
  test("is closed, started, the character picked, and the Queue goes on", async () => {
    const { sim, queue, begin } = await freezing();
    const item = await begin();
    const waiting = queue.enqueue("next");
    await advance(PROVEN_BY + RESTARTED_BY);
    expect(sim.closesAt).toHaveLength(1);
    expect(sim.startsAt).toHaveLength(1);
    expect(plays(sim)).toHaveLength(1);
    expect(sim.shows()).toEqual({ scene: "map", name: "Mudkip" });
    expect(queue.starts).toEqual(["busy", "game-restart", "busy"]);
    expect(queue.engine.get().queue.map((i) => i.itemId)).toEqual([
      item,
      waiting,
    ]);
    expect(queue.activity()).toBeNull();
    expect(queue.backs).toMatchObject([
      { isRestarted: true, character: "same" },
    ]);
    expect(queue.ends.map((e) => [e.id, e.outcome])).toEqual([
      ["busy", "cancelled"],
      ["game-restart", "completed"],
    ]);
  });

  test("the player sees each step with one start time, then a notice", async () => {
    const { queue, begin } = await freezing();
    await begin();
    const seen = new Set<string>();
    const starts = new Set<number>();
    await until(() => {
      const activity = queue.activity();
      if (activity?.kind === "restarting") {
        seen.add(activity.step);
        starts.add(activity.startedAt);
      }
      return queue.notices().length > 0;
    });
    expect([...seen]).toEqual(["closing", "starting", "picking", "in-play"]);
    expect(starts.size).toBe(1);
    const [notice] = queue.notices();
    expect(notice).toMatchObject({
      kind: "restarted",
      at: [...starts][0]!,
    });
    if (notice?.kind === "restarted") {
      expect(notice.tookMs).toBe(Date.now() - notice.at);
      expect(notice.lostMs).toBeGreaterThanOrEqual(0);
    }
    expect(said("back in play after")).toBe(1);
  });

  test("a game that does not go when asked is forced", async () => {
    const { sim, queue } = await restarting({ close: "forced" });
    await advance(RESTARTED_BY);
    expect(sim.startsAt[0]! - sim.closesAt[0]!).toBeGreaterThan(10 * SEC);
    expect(queue.backs).toHaveLength(1);
  });

  test("an item that does not start over ends, and the game is restarted all the same", async () => {
    const { queue } = await restarting({}, "once");
    expect(queue.engine.get().queue).toEqual([]);
    await advance(RESTARTED_BY);
    expect(queue.backs).toMatchObject([{ character: "same" }]);
    expect(queue.notices()).toMatchObject([
      { kind: "restarted" },
      { kind: "ended", scriptName: "once" },
    ]);
    expect(queue.starts).toEqual(["once", "game-restart"]);
  });

  test("the picture of the name decides, not the older Local save", async () => {
    const { sim, queue } = await restarting({
      inPlay: "Pebble",
      inSave: "Mudkip",
    });
    await advance(RESTARTED_BY);
    expect(sim.shows()).toEqual({ scene: "map", name: "Pebble" });
    expect(queue.backs).toMatchObject([{ character: "same" }]);
  });

  test("Play needs a second press", async () => {
    const { sim, queue } = await restarting({ deadPlays: 1 });
    await advance(RESTARTED_BY);
    expect(plays(sim)).toHaveLength(2);
    expect(queue.backs).toHaveLength(1);
  });
});

describe("back in play", () => {
  const clicksOn = (sim: GameSim, on: string) =>
    sim.inputs.filter((i) => i.on === on);

  test("a message from Lava is closed, then AUTO is turned on as the last step", async () => {
    const { sim, queue } = await restarting({ auto: "on", lavaAfterMs: 3000 });
    await until(() => queue.backs.length > 0);
    expect(clicksOn(sim, "lava-x")).toHaveLength(1);
    // What the Queue's next Run clicks hits nothing of these.
    const hits = sim.inputs.flatMap((i) => i.on ?? []);
    expect(hits.slice(-3)).toEqual(["play", "lava-x", "auto"]);
    expect(sim.auto()).toBe("on");
    expect(said("cannot claim")).toBe(1);
    expect(
      said(
        "AUTO was on in the frozen Frame, off on arrival, on after the app set it"
      )
    ).toBe(1);
  });

  test("the look for the message ends after 5 s", async () => {
    const { sim, queue, step } = await restarting({ lavaAfterMs: 20 * SEC });
    await until(() => step() === "in-play" && sim.shows().scene === "map");
    const onMapAt = Date.now();
    await until(() => queue.backs.length > 0);
    // The look at the picture that moves takes a second or two before it.
    expect(Date.now() - onMapAt).toBeWithin(5 * SEC, 9 * SEC);
    expect(clicksOn(sim, "lava-x")).toEqual([]);
  });

  test("a message that stays gets three clicks, and the restart still counts", async () => {
    const { sim, queue } = await restarting({
      auto: "on",
      lavaAfterMs: 0,
      lostLavaClicks: 99,
    });
    await until(() => queue.backs.length > 0);
    expect(clicksOn(sim, "lava-x")).toHaveLength(3);
    expect(sim.auto()).toBe("on");
    expect(said("still there after 3 clicks")).toBe(1);
    expect(queue.notices()).toMatchObject([{ kind: "restarted" }]);
  });

  test("AUTO that does not turn on is a warning, not a failed restart", async () => {
    const { sim, queue } = await restarting({ auto: "on", lostAutoClicks: 99 });
    await until(() => queue.backs.length > 0);
    expect(clicksOn(sim, "auto")).toHaveLength(3);
    expect(sim.auto()).toBe("off");
    expect(
      getLogs().filter(
        ({ level, message }) =>
          level === "warn" && message.includes("AUTO could not be turned on")
      )
    ).toHaveLength(1);
    expect(queue.notices()).toMatchObject([{ kind: "restarted" }]);
  });

  test("AUTO that was off stays off", async () => {
    const { sim, queue } = await restarting({ auto: "off" });
    await until(() => queue.backs.length > 0);
    expect(clicksOn(sim, "auto")).toEqual([]);
    expect(said("AUTO was off in the frozen Frame, off on arrival")).toBe(1);
  });

  test("another character in play: AUTO is not touched", async () => {
    const { sim, queue, reason, step } = await restarting({ auto: "on" });
    await until(() => step() === "in-play");
    sim.playerSwitchesTo("Pebble");
    await until(() => queue.activity()?.kind === "blocked");
    expect(reason()?.kind).toBe("other-character");
    expect(clicksOn(sim, "auto")).toEqual([]);
  });

  test("a game the player started gets no click at all", async () => {
    const { sim, queue, begin } = await freezing({ auto: "on" }, false);
    await begin("once");
    await advance(PROVEN_BY);
    sim.playerRestarts();
    const { length: inputs } = sim.inputs;
    queue.restart.setSwitch(true);
    await until(() => queue.backs.length > 0);
    expect(sim.inputs).toHaveLength(inputs);
    expect(said("cannot claim")).toBe(0);
  });

  /** A Run that is cut off on a trip, as Research keeps its way home. */
  const onATrip = async (startsOver: boolean) => {
    const sim = createGameSim({ auto: "on" });
    const queue: SimQueue = createSimQueue(
      sim,
      {
        trip: {
          recurring: false,
          startsOver: () => startsOver,
          onCutOff: (_, run) => ways.cutOff(run.itemId, run.startsOver),
          run: async (context) => {
            ways.ofRun(itemId).leaves({
              character: 0,
              map: 1,
              end: 1,
              auto: "on",
              place: () => "a map",
            });
            await busy(context);
          },
        },
        next: { recurring: false, startsOver: () => true, run: busy },
      },
      () => ways.isKept()
    );
    const ways = createWayHomes(() => queue.engine.get().queue);
    open.push(queue);
    queue.restart.setSwitch(true);
    const itemId = queue.enqueue("trip");
    queue.enqueue("next");
    await advance(5 * SEC);
    sim.freeze();
    await until(() => queue.published.includes("restarting"));
    return { sim, queue, itemId };
  };

  test("a Run that kept its way home sets AUTO itself", async () => {
    const { sim, queue } = await onATrip(true);
    await until(() => queue.backs.length > 0);
    expect(clicksOn(sim, "auto")).toEqual([]);
    expect(said("Research sets it")).toBe(1);
  });

  test("its item left the Queue meanwhile: the restart turns AUTO on", async () => {
    const { sim, queue, itemId } = await onATrip(true);
    queue.engine.remove(itemId);
    await until(() => queue.backs.length > 0);
    expect(sim.auto()).toBe("on");
  });

  test("an item that does not start over keeps no way home: AUTO is turned on", async () => {
    const { sim, queue } = await onATrip(false);
    await until(() => queue.backs.length > 0);
    expect(sim.auto()).toBe("on");
  });
});

describe("what is written down", () => {
  /** The transcript of the restart's own Run. */
  const transcript = () =>
    getLogs()
      .filter(({ scriptId }) => scriptId === "game-restart")
      .map(({ message }) => message)
      .join("\n");

  test("each measured fact is in the restart's own transcript", async () => {
    const { queue } = await restarting({
      auto: "on",
      close: "forced",
      blackUntil: 2,
    });
    await until(() => queue.backs.length > 0);
    const text = transcript();
    for (const fact of [
      /the last Heartbeat was \d+ s old/,
      /the resize of the Freeze check woke the game: no/,
      /had to be forced: asked for 10\.0 s, gone 0\.9 s after that/,
      /Steam's Running is 0 after 3\.3 s/,
      /its process came after 0\.8 s, its window after 1\.3 s/,
      /the Windows session was disconnected/,
      /the first picture came 1\d\.\d s after the window, with 2 resizes/,
      /the Play button is there, \d+\.\d s after the first picture/,
      /in play \d+\.\d s after Play/,
      /AUTO was on in the frozen Frame, off on arrival, on after/,
    ]) {
      expect(text).toMatch(fact);
    }
  });

  test("a game that went when asked, and a resize that failed", async () => {
    const { queue } = await restarting({ resize: "fails" });
    await until(() => queue.backs.length > 0);
    expect(transcript()).toContain("it went 1.0 s after it was asked");
    expect(transcript()).toContain("woke the game: not known, it failed");
  });

  test("a black window that stays black says for how long", async () => {
    const { queue } = await restarting({
      blackUntil: Number.POSITIVE_INFINITY,
    });
    await until(() => queue.activity()?.kind === "blocked");
    expect(transcript()).toMatch(/no picture 18\d\.\d s after the window/);
  });

  test("a Frame of each step is kept beside the transcript, and no log line tells where", async () => {
    const { sim, queue } = await restarting({ auto: "on", lavaAfterMs: 0 });
    await until(() => queue.backs.length > 0);
    const files = sim.keptFrames.map(({ path }) => path.split(/[\\/]/));
    expect(files.map((parts) => parts.at(-1))).toEqual([
      "00-frozen.png",
      "01-first-picture.png",
      "02-main-menu.png",
      "03-in-play.png",
      "04-done.png",
    ]);
    const runId = getLogs().find((l) => l.scriptId === "game-restart")!.runId!;
    expect(new Set(files.map((parts) => parts.at(-2)))).toEqual(
      new Set([`${runId}-frames`])
    );
    expect(JSON.stringify(getLogs())).not.toContain(".png");
    expect(queue.recorded).toEqual([]);
  });

  test("a try that fails keeps what was there then", async () => {
    const { sim, queue } = await restarting({ deadPlays: 9 });
    await until(() => queue.activity()?.kind === "blocked");
    expect(sim.keptFrames.at(-1)?.path).toEndWith("failed.png");
  });

  const wholes: [string, SimOptions][] = [
    ["all good", { auto: "on", lavaAfterMs: 0, close: "forced" }],
    ["no bar on the frozen Frame", { noBar: true, auto: "on" }],
    ["the name nowhere", { inPlay: "Gone", inSave: "Pebble" }],
    ["Play does nothing", { deadPlays: 9 }],
  ];
  for (const [what, options] of wholes) {
    test(`no name and no picture of one is in any line: ${what}`, async () => {
      await restarting(options);
      await advance(5 * MIN);
      const lines = getLogs();
      expect(lines.length).toBeGreaterThan(10);
      for (const { message } of lines) {
        for (const name of [...SIM_NAMES, "Gone"]) {
          expect(message).not.toContain(name);
        }
        // A picture on the wire is one long base64 word.
        expect(message).not.toMatch(/[A-Za-z0-9+/=]{60,}/);
        expect(message).not.toContain("name-picture");
      }
    });
  }
});

describe("the black window", () => {
  test("is resized at once, and then no more once it shows a picture", async () => {
    const { sim } = await restarting();
    const before = sim.resizesAt.length;
    await advance(RESTARTED_BY);
    const [first, ...more] = sim.resizesAt.slice(before);
    // Process and window take 1.3 s.
    expect(first! - sim.startsAt[0]!).toBeLessThan(1.5 * SEC);
    expect(more).toEqual([]);
  });

  test("is resized every 10 s while it stays black", async () => {
    const { sim, queue } = await restarting({ blackUntil: 4 });
    const before = sim.resizesAt.length;
    await advance(RESTARTED_BY);
    const at = sim.resizesAt.slice(before);
    expect(at).toHaveLength(4);
    for (const [i, time] of at.slice(1).entries()) {
      expect(Math.round((time - at[i]!) / SEC)).toBeWithin(10, 12);
    }
    expect(queue.backs).toHaveLength(1);
  });
});

describe("a step that fails blocks the Queue with its reason", () => {
  const cases: [string, SimOptions, object, number][] = [
    [
      "no Steam: nothing is closed",
      { steam: "missing" },
      { step: "closing", because: "steam-missing" },
      SEC,
    ],
    [
      "no rights to close it",
      { close: "no-rights" },
      { step: "closing", because: "no-rights" },
      SEC,
    ],
    [
      "it is still there after it was forced",
      { close: "not-closed" },
      { step: "closing", because: "not-closed" },
      20 * SEC,
    ],
    [
      "Steam asks something",
      { steam: "asks" },
      { step: "starting", because: "no-process" },
      MIN,
    ],
    [
      "no window",
      { steam: "no-window" },
      { step: "starting", because: "no-window" },
      30 * SEC,
    ],
    [
      "black for good",
      { blackUntil: Number.POSITIVE_INFINITY },
      { step: "starting", because: "no-main-menu" },
      3 * MIN,
    ],
    [
      "no main menu",
      { loadingMs: Number.POSITIVE_INFINITY },
      { step: "starting", because: "no-main-menu" },
      3 * MIN,
    ],
    [
      "no character can be picked",
      { lostPicks: 9 },
      { step: "picking", because: "no-pick" },
      20 * SEC,
    ],
    [
      "Play does nothing",
      { deadPlays: 9 },
      { step: "picking", because: "play-dead" },
      20 * SEC,
    ],
    [
      "never in play",
      { stuckAfterPlay: true },
      { step: "in-play", because: "not-in-play" },
      MIN,
    ],
  ];
  for (const [what, options, reason, limit] of cases) {
    test(what, async () => {
      const { sim, queue, item, ...on } = await restarting(options);
      const began = Date.now();
      await until(() => queue.activity()?.kind === "blocked");
      expect(on.reason()).toEqual({ kind: "step-failed", ...reason } as never);
      // Its own limit, and what the good steps before it take.
      expect(Date.now() - began).toBeWithin(limit - SEC, limit + 40 * SEC);
      await advance(30 * MIN);
      expect(queue.starts).toEqual(["busy", "game-restart"]);
      expect(queue.engine.get().queue.map((i) => i.itemId)).toEqual([item]);
      expect(sim.closesAt.length).toBeLessThanOrEqual(1);
      expect(sim.startsAt.length).toBeLessThanOrEqual(1);
      expect(said("game restart: failed at")).toBe(1);
    });
  }

  test("the player brings the character back in play: the Queue goes on", async () => {
    const { sim, queue, reason } = await restarting({ steam: "asks" });
    await until(() => reason()?.kind === "step-failed");
    sim.playerRestarts();
    await advance(5 * MIN);
    expect(queue.starts).toEqual(["busy", "game-restart", "busy"]);
    expect(queue.notices()).toEqual([]);
  });
});

describe("the last look", () => {
  test("the picture moves again: nothing is closed and the same Run goes on", async () => {
    const { sim, queue, begin } = await freezing({
      onAsk: (op) => {
        if (op === "keepName") {
          sim.wake();
        }
      },
    });
    await begin();
    await advance(PROVEN_BY);
    expect(queue.activity()).toBeNull();
    expect(queue.starts).toEqual(["busy"]);
    expect(queue.ends).toEqual([]);
    expect(queue.backs).toEqual([]);
    expect(sim.closesAt).toEqual([]);
    expect(sim.inputs.length).toBeGreaterThan(10);
  });

  test("the game is gone: it stays closed", async () => {
    const { sim, queue, begin } = await freezing({
      onAsk: (op) => {
        if (op === "keepName") {
          sim.vanish();
        }
      },
    });
    await begin("once");
    await advance(PROVEN_BY + 20 * MIN);
    // The Run goes on and meets that itself, as today.
    expect(queue.ends).toMatchObject([{ id: "once", outcome: "failed" }]);
    expect(sim.closesAt).toEqual([]);
    expect(sim.startsAt).toEqual([]);
  });

  const late: [string, (sim: GameSim) => void, string][] = [
    ["gone", (sim) => sim.vanish(), "left-to-player"],
    [
      "restarted by the player",
      (sim) => sim.playerRestarts("Pebble"),
      "left-to-player",
    ],
    ["another still picture", (sim) => sim.freeze(), "step-failed"],
  ];
  for (const [what, change, kind] of late) {
    test(`${what} just as the backend looks: nothing is closed or started`, async () => {
      const { sim, queue, reason } = await restartingUntilClose((all) =>
        change(all.sim)
      );
      await until(() => queue.activity()?.kind === "blocked");
      expect(reason()?.kind).toBe(kind as never);
      await advance(MIN / 2);
      expect(sim.closesAt).toEqual([]);
      expect(sim.startsAt).toEqual([]);
    });
  }

  test("it wakes just as the backend looks: the Queue goes on with the same game", async () => {
    const { queue } = await restartingUntilClose((all) => all.sim.wake());
    await advance(10 * SEC);
    expect(queue.backs).toMatchObject([
      { isRestarted: false, character: "same" },
    ]);
    expect(queue.starts).toEqual(["busy", "game-restart", "busy"]);
    expect(queue.notices()).toEqual([]);
  });

  test("a game that disappears during the check stays closed", async () => {
    const { sim, queue, begin } = await freezing();
    await begin("once");
    await advance(MIN);
    sim.vanish();
    await advance(20 * MIN);
    expect(queue.starts).toEqual(["once"]);
    expect(sim.startsAt).toEqual([]);
  });
});

describe("the switch", () => {
  test("is off until it is turned on: a proof only blocks", async () => {
    const { sim, queue, begin, reason } = await freezing({}, false);
    await begin();
    await advance(30 * MIN);
    expect(reason()).toMatchObject({ kind: "frozen", canRestart: true });
    expect(queue.activity()).toMatchObject({ buttons: [] });
    expect(sim.closesAt).toEqual([]);
    expect(queue.starts).toEqual(["busy"]);
  });

  test("turned on while the Queue is blocked, it starts the restart at once", async () => {
    const { sim, queue, begin } = await freezing({}, false);
    await begin();
    await advance(20 * MIN);
    queue.restart.setSwitch(true);
    expect(queue.activity()).toMatchObject({
      kind: "restarting",
      step: "closing",
    });
    await advance(RESTARTED_BY);
    expect(sim.closesAt).toHaveLength(1);
    expect(queue.starts).toEqual(["busy", "game-restart", "busy"]);
  });

  test("turned on after the player restarted the game: that one is left alone", async () => {
    const { sim, queue, begin, reason } = await freezing({}, false);
    await begin();
    await advance(PROVEN_BY);
    sim.vanish();
    sim.playerStarts();
    await advance(20 * SEC);
    queue.restart.setSwitch(true);
    await advance(10 * SEC);
    expect(reason()?.kind).toBe("left-to-player");
    expect(sim.closesAt).toEqual([]);
    expect(plays(sim)).toEqual([]);
  });

  test("turned on with a character in play already: the Queue goes on, nothing is clicked", async () => {
    const { sim, queue, begin } = await freezing({}, false);
    await begin();
    await advance(PROVEN_BY);
    sim.playerRestarts();
    queue.restart.setSwitch(true);
    await advance(LOOKED);
    expect(queue.starts).toEqual(["busy", "game-restart", "busy"]);
    expect(queue.notices()).toEqual([]);
    expect(sim.closesAt).toEqual([]);
  });

  test("turned on with no Frozen game, or after the wait has another reason, it starts nothing", async () => {
    const { sim, queue, begin } = await freezing(
      { localSave: "unreadable" },
      false
    );
    queue.restart.setSwitch(true);
    expect(queue.activity()).toBeNull();
    await begin();
    await advance(PROVEN_BY);
    queue.restart.setSwitch(false);
    queue.restart.setSwitch(true);
    await advance(MIN);
    expect(queue.activity()).toMatchObject({ reason: { kind: "no-proof" } });
    expect(queue.starts).toEqual(["busy"]);
    expect(sim.closesAt).toEqual([]);
  });

  test("no place kept, no close", async () => {
    const { sim, queue, begin, reason } = await freezing({ inSave: "Nobody" });
    await begin();
    await advance(30 * MIN);
    expect(reason()).toMatchObject({ kind: "frozen", canRestart: false });
    expect(queue.activity()).toMatchObject({ buttons: ["look-now"] });
    expect(sim.closesAt).toEqual([]);
  });
});

describe("stopped", () => {
  type All = Awaited<ReturnType<typeof restarting>>;
  const ways: [string, (all: All) => void, boolean][] = [
    ["the switch", ({ queue }) => queue.restart.setSwitch(false), true],
    ["clear all", ({ queue }) => queue.engine.clear(), false],
    ["the last ×", ({ queue, item }) => queue.engine.remove(item), false],
    ["panic", ({ queue }) => void queue.engine.stopAll(), false],
  ];
  for (const [way, stop, canRestart] of ways) {
    for (const at of ["closing", "starting", "picking", "in-play"] as const) {
      test(`by ${way} while ${at}`, async () => {
        const all = await restarting({ close: "forced", loadingMs: 30 * SEC });
        const { sim, queue, reason, step } = all;
        await until(
          () => step() === at && (at !== "closing" || sim.closesAt.length === 1)
        );
        const { length: inputs } = sim.inputs;
        const { length: starts } = sim.startsAt;
        stop(all);
        // A close that has begun is finished: 11 s here.
        await advance(at === "closing" ? 12 * SEC : SEC);
        expect(reason()).toEqual({
          kind: "stopped",
          game: at === "closing" ? "closed" : "started",
          canRestart,
        });
        const isClosed = at === "closing";
        expect(queue.notices()).toMatchObject(
          isClosed ? [{ kind: "stays-closed" }] : []
        );
        // In play by itself after Play, it may go on; before, nothing does.
        if (at !== "in-play") {
          await advance(30 * MIN);
          expect(queue.starts).toEqual(["busy", "game-restart"]);
        }
        expect(sim.inputs).toHaveLength(inputs);
        expect(sim.startsAt).toHaveLength(starts);
        expect(sim.closesAt).toHaveLength(1);
      });
    }
  }

  test("by the switch before the close: the game is left as it is", async () => {
    const { sim, queue, reason } = await restartingUntilClose((all) =>
      all.queue.restart.setSwitch(false)
    );
    await advance(SEC);
    expect(sim.closesAt).toEqual([]);
    expect(reason()).toMatchObject({ kind: "frozen", canRestart: true });
    expect(queue.notices()).toEqual([]);
  });

  test("turned on again, it goes on from what is there", async () => {
    const { sim, queue, step } = await restarting();
    await until(() => step() === "starting");
    await until(() => sim.startsAt.length === 1);
    queue.restart.setSwitch(false);
    await advance(MIN);
    expect(queue.activity()?.kind).toBe("blocked");
    queue.restart.setSwitch(true);
    await advance(RESTARTED_BY);
    expect(sim.closesAt).toHaveLength(1);
    expect(sim.startsAt).toHaveLength(1);
    expect(queue.starts.at(-1)).toBe("busy");
    expect(queue.notices()).toMatchObject([{ kind: "restarted" }]);
  });

  test("somebody answered Steam late: the game that came is taken as it is", async () => {
    const { sim, queue, reason } = await restarting({ steam: "asks" });
    await until(() => reason()?.kind === "step-failed");
    sim.steamAnswers();
    await advance(5 * MIN);
    expect(plays(sim)).toEqual([]);
    queue.restart.setSwitch(false);
    queue.restart.setSwitch(true);
    await advance(RESTARTED_BY);
    expect(sim.startsAt).toHaveLength(1);
    expect(plays(sim)).toHaveLength(1);
    expect(queue.starts.at(-1)).toBe("busy");
  });

  test("off and on again during the close: it is not lost", async () => {
    const { sim, queue } = await restarting({ close: "forced" });
    await until(() => sim.closesAt.length === 1);
    queue.restart.setSwitch(false);
    await advance(SEC);
    queue.restart.setSwitch(true);
    await advance(RESTARTED_BY);
    expect(sim.closesAt).toHaveLength(1);
    expect(queue.starts.at(-1)).toBe("busy");
    expect(queue.notices()).toMatchObject([{ kind: "restarted" }]);
  });

  test("emptied for good: turning the switch on again starts nothing", async () => {
    const { sim, queue } = await restarting({ close: "forced" });
    await until(() => sim.closesAt.length === 1);
    queue.engine.clear();
    await advance(MIN);
    queue.enqueue("next");
    queue.restart.setSwitch(false);
    queue.restart.setSwitch(true);
    await advance(30 * MIN);
    expect(sim.startsAt).toEqual([]);
    // Nobody is waited for: any character the player brings back will do.
    sim.playerRestarts("Pebble");
    sim.playerAllowsAnyone();
    await advance(11 * MIN);
    expect(queue.starts.at(-1)).toBe("next");
  });

  test("one item of several removed: the restart goes on for the others", async () => {
    const { queue, item } = await restarting();
    queue.enqueue("next");
    queue.engine.remove(item);
    await advance(RESTARTED_BY);
    expect(queue.starts).toEqual(["busy", "game-restart", "next"]);
  });

  test("pause: no notice, and resume goes on from what is there", async () => {
    const { sim, queue } = await restarting({ close: "forced" });
    await until(() => sim.closesAt.length === 1);
    queue.engine.pause();
    await advance(MIN);
    expect(sim.startsAt).toEqual([]);
    expect(queue.notices()).toEqual([]);
    queue.engine.resume();
    await advance(RESTARTED_BY);
    expect(sim.closesAt).toHaveLength(1);
    expect(sim.startsAt).toHaveLength(1);
    expect(queue.starts.at(-1)).toBe("busy");
  });

  test("resume with another character in play takes that one", async () => {
    const { sim, queue } = await restarting({ close: "forced" });
    await until(() => sim.closesAt.length === 1);
    queue.engine.pause();
    await advance(MIN);
    sim.playerRestarts("Pebble");
    sim.playerAllowsAnyone();
    queue.engine.resume();
    await advance(30 * SEC);
    expect(queue.backs).toMatchObject([{ character: "other" }]);
    expect(queue.starts.at(-1)).toBe("busy");
  });
});

describe("the character", () => {
  test("the name nowhere: Play is never pressed and the player has to pick", async () => {
    const { sim, queue, reason } = await restarting({
      names: ["Mudkip", "Pebble"],
      inPlay: "Gone",
      inSave: "Pebble",
    });
    await until(() => queue.activity()?.kind === "blocked");
    expect(reason()).toEqual({ kind: "name-not-found", frozeWith: "Pebble" });
    expect(picks(sim)).toHaveLength(2);
    expect(plays(sim)).toEqual([]);
    await advance(30 * MIN);
    expect(queue.starts).toEqual(["busy", "game-restart"]);
  });

  test("the player brings another one in play: nothing goes on until he says so", async () => {
    const { sim, queue, reason, step } = await restarting();
    await until(() => step() === "in-play");
    sim.playerSwitchesTo("Pebble");
    await until(() => queue.activity()?.kind === "blocked");
    expect(reason()).toEqual({ kind: "other-character", frozeWith: "Mudkip" });
    await advance(30 * MIN);
    expect(queue.starts).toEqual(["busy", "game-restart"]);
    sim.playerAllowsAnyone();
    queue.block.goOnWithAnyone();
    await advance(LOOKED);
    expect(queue.starts.at(-1)).toBe("busy");
  });

  test("no bar on the frozen Frame: the Players screen says who is in play", async () => {
    const { sim, queue } = await restarting({ noBar: true, inPlay: "Pebble" });
    await advance(RESTARTED_BY);
    expect(queue.backs).toMatchObject([{ character: "same" }]);
    expect(sim.isPlayersOpen()).toBe(false);
  });

  test("no bar, and the Players screen shows another place: not sure, so the player decides", async () => {
    const { sim, queue, reason, step } = await restarting({ noBar: true });
    await until(() => step() === "in-play");
    sim.playerSwitchesTo("Pebble");
    await until(() => queue.activity()?.kind === "blocked");
    expect(reason()?.kind).toBe("other-character");
    // A look without input cannot tell, so it never ends the block.
    await advance(30 * MIN);
    expect(queue.starts).toEqual(["busy", "game-restart"]);
    sim.playerAllowsAnyone();
    queue.block.goOnWithAnyone();
    await advance(LOOKED);
    expect(queue.starts.at(-1)).toBe("busy");
  });

  test("no bar, stopped after Play: the block does not take the character unseen", async () => {
    const { queue, reason, step } = await restarting({ noBar: true });
    await until(() => step() === "in-play");
    queue.restart.setSwitch(false);
    await advance(5 * MIN);
    expect(reason()?.kind).toBe("other-character");
    expect(queue.starts).toEqual(["busy", "game-restart"]);
  });
});

describe("a Run of its own", () => {
  test("is in the status, ends with /cancel, and is not recorded", async () => {
    const { sim, queue, reason } = await restarting();
    const [own, ...others] = queue.engine.adhoc();
    expect(others).toEqual([]);
    expect(own).toMatchObject({ scriptId: "game-restart", probe: false });
    expect(queue.engine.get().runningItem).toBeNull();
    await until(() => sim.closesAt.length === 1);
    queue.engine.remove(own!.itemId);
    await advance(10 * SEC);
    expect(queue.engine.adhoc()).toEqual([]);
    expect(reason()).toMatchObject({ kind: "stopped", game: "closed" });
    expect(queue.ends.at(-1)).toMatchObject({
      id: "game-restart",
      outcome: "cancelled",
    });
    expect(queue.recorded).toEqual([]);
  });

  test("ad-hoc Runs end with the close; new ones and input Probes wait until it is in play", async () => {
    const { sim, queue, begin } = await freezing({}, false);
    await begin();
    await advance(PROVEN_BY);
    const itemId = queue.runAdhoc("idle");
    await advance(SEC);
    queue.restart.setSwitch(true);
    await until(() => sim.closesAt.length === 1);
    expect(queue.engine.isAdhocRunning(itemId)).toBe(false);
    expect(() => queue.runAdhoc("next")).toThrow("no ad-hoc Run");
    await expect(
      queue.engine.runProbe("click", [{ x: 1, y: 1 }])
    ).rejects.toThrow("no ad-hoc Run");
    await expect(
      queue.engine.runProbe("look", [{ image: "nowhere" }])
    ).resolves.toHaveProperty("result");
    await advance(RESTARTED_BY);
    expect(() => queue.runAdhoc("next")).not.toThrow();
  });

  test("an ad-hoc Run never leads to a restart", async () => {
    const { sim, queue } = await freezing();
    queue.runAdhoc("idle");
    await advance(5 * SEC);
    sim.freeze();
    await advance(20 * MIN);
    expect(sim.closesAt).toEqual([]);
    expect(queue.activity()).toBeNull();
  });
});

describe("quitting the app", () => {
  test("waits for the game that is being closed", async () => {
    const { sim, queue, begin } = await freezing({ close: "forced" });
    await begin();
    expect(queue.restart.closingGame()).toBeNull();
    await until(() => sim.closesAt.length === 1);
    expect(queue.restart.closingGame()).toMatchObject({ id: 7 });
    // Also when the Queue was emptied meanwhile.
    queue.engine.clear();
    expect(queue.restart.closingGame()).not.toBeNull();
    await advance(20 * SEC);
    expect(queue.restart.closingGame()).toBeNull();
  });

  const waits = (looksUntilGone: number): number => {
    let waited = 0;
    let looks = 0;
    waitForClose(
      { id: 7, startedAt: 1 },
      {
        isThere: () => looks++ < looksUntilGone,
        sleep: (ms) => {
          waited += ms;
        },
      }
    );
    return waited;
  };

  test("no longer than the close may take", () => {
    expect(waits(30)).toBe(30 * 100 + SEC);
    expect(waits(Number.POSITIVE_INFINITY)).toBe(21 * SEC);
    let slept = false;
    waitForClose(null, {
      sleep: () => {
        slept = true;
      },
    });
    expect(slept).toBe(false);
  });
});

describe("the sim refuses", () => {
  const run = () => ({ runId: "r", token: createCancellationToken() });

  test("a start while the game is there, and one of a game the app did not close", async () => {
    const sim = createGameSim();
    await expect(sim.control.startGame(run())).rejects.toThrow("forbidden");
    sim.vanish();
    await expect(sim.control.startGame(run())).rejects.toThrow("forbidden");
    expect(sim.takeFaults()).toHaveLength(2);
  });

  test("a fourth close, and input of another Run before the right character is back", async () => {
    const sim = createGameSim({ close: "not-closed" });
    sim.freeze();
    await sim.control.stillPicture();
    await advance(11 * SEC);
    const proof = await sim.control.stillPicture();
    for (let i = 0; i < 3; i++) {
      const closing = sim.control.closeGame(run(), proof);
      closing.catch(() => {});
      await advance(21 * SEC);
      await expect(closing).rejects.toThrow("still there");
    }
    await expect(sim.control.closeGame(run(), proof)).rejects.toThrow(
      "forbidden"
    );
    expect(sim.takeFaults()).toHaveLength(1);
  });

  test("a click of the restart on the map or on a game the player started, and other input meanwhile", async () => {
    const { sim, step } = await restarting();
    await until(() => step() === "picking");
    await expect(sim.game().click({ x: 1, y: 1 })).rejects.toThrow("forbidden");
    sim.isRestart("app");
    sim.playerRestarts();
    await expect(sim.game().click({ x: 1, y: 1 })).rejects.toThrow("forbidden");
    expect(sim.takeFaults().length).toBeGreaterThanOrEqual(2);
  });
});
