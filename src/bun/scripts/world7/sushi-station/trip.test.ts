// A Cycle's way to the World 7 town and back (#740, ADR 0115): the world map
// and AUTO are the Research sim's, the station is a Recording.

import {
  afterAll,
  afterEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NO_TRIP_TEXT } from "@/shared/research/trip";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { RawJson } from "@/types/raw-json";
import type { ScriptMap } from "@/types/scripts";
import type { Whereabouts } from "@/types/whereabouts";
import type { Game, Target } from "../../../game/game";
import { openGameRun } from "../../../game/game-run";
import { GameError } from "../../../game/protocol";
import type {
  RecordedInput,
  RecordedLook,
  RecordingStep,
} from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { createQueueEngine, type QueueEngine } from "../../../queue/engine";
import { endWithLastRun } from "../../../queue/last-run";
import { bindSave, noSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { createAfterRestart } from "../../_shared/away/after-restart";
import {
  createKeptStranded,
  HONOURED_MS,
} from "../../_shared/away/kept-stranded";
import {
  createLeftCharacter,
  type LeftCharacter,
} from "../../_shared/away/left-character";
import { FrozenFrames } from "../../_shared/back-off";
import { UnfinishedGameStands } from "../../_shared/unfinished-game";
import {
  defineScript,
  type ExitCleanup,
  isAutoMode,
  type ScriptContext,
} from "../../define-script";
import { GAME_MENU } from "../../game-nav/world-map";
import { createSim, type SimOptions } from "../research/testing/game-sim";
import {
  type AutoRun,
  COOK_BUTTON,
  COOK_WAIT_MS,
  createAutoMemory,
  runAutoCycle,
  STAY_IN_TOWN_MS,
} from "./auto";
import { bringLeftHome } from "./bring-home";
import { createFrozenState } from "./frozen";
import { inPlacePlanning, type SushiPlanning } from "./planning-thread";
import { CLOSE_TRIES, closeStation, GLOVE } from "./station";
import {
  type ManualMode,
  type ModeRun,
  runSushiMode,
  VERIFY_TIMEOUT_MS,
} from "./sushi-modes";
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";
import {
  boardLook,
  firesLook,
  fuelBarLook,
  gloveLook,
  gloveWaitLook,
  lavaMessageLook,
  readyLooks,
  recording,
  type SaveSpec,
  saveRead,
  slotPoint,
  stationLook,
  tabLook,
  verifyLook,
} from "./testing/sushi-recording";
import { createCycleTrip, type CycleTripDeps, WAY_HOME_TEXT } from "./trip";

const dir = mkdtempSync(join(tmpdir(), "sushi-trip-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const HOME = 251;
const TOWN = 300;
const CHARACTER = 2;

const cook = {
  op: "click",
  point: COOK_BUTTON,
  options: SUSHI_CLICK_OPTIONS,
} as const;
const gloveClick = { ...cook, point: GLOVE };

const B0 = ["5 . ."];
/** A Cycle with one Cook that shows nothing, which runs to its sleep. */
const DONE: RecordingStep[] = [
  {
    looks: [...readyLooks(), boardLook(B0), fuelBarLook(4), firesLook()],
    input: cook,
  },
  {
    looks: [verifyLook(B0, [1], COOK_WAIT_MS, B0, true), gloveLook("off")],
  },
];
/** MOVE mode does not go off: a stop that the Cycle names "MOVE". */
const MOVE_STAYS_ON: RecordingStep[] = [
  {
    looks: [
      lavaMessageLook(false),
      stationLook("sushi-tab"),
      tabLook("sushi"),
      gloveLook("on"),
    ],
    input: gloveClick,
  },
  { looks: [gloveLook("on"), gloveWaitLook("on", "on")] },
];
const MOVE_WHY = "stop — MOVE mode stayed on after a click on the glove";

const SPEC: SaveSpec = {
  rows: B0,
  upgrades: { 43: 1, 6: 3 },
  highestTierEver: 5,
  cookTier: 4,
  fuel: 165,
};

const setUp = (
  given: Partial<SimOptions> & {
    whereabouts?: Partial<Whereabouts>;
    trip?: Partial<CycleTripDeps>;
    left?: LeftCharacter;
  } = {}
) => {
  const sim = createSim(
    { map: HOME, rolls: 0, missing: [], ...given },
    ({ map }) => ({ data: { map } }) as unknown as RawJson
  );
  const { deps, state, logs } = sim;
  const left = given.left ?? createLeftCharacter();
  const kept: string[] = [];
  const tripDeps: CycleTripDeps = {
    game: deps.game,
    save: deps.save,
    log: deps.log,
    wait: deps.wait,
    now: deps.now,
    clearScreen: deps.clearScreen,
    savedOf: ({ save }) => ({
      character: CHARACTER,
      whereabouts: {
        currentMap: (save.data as unknown as { map: number }).map,
        killsLeft: [],
        killsLeftOfAll: [],
        oasisOpen: true,
        riftOpen: true,
        carriesTeleportBane: false,
        isInForm: false,
        ...given.whereabouts,
      },
    }),
    left,
    beforeMode: async () => ({}),
    keepWayHome: () => void kept.push("way home"),
    awayFor: () => null,
    ...given.trip,
  };
  const trip = createCycleTrip(tripDeps);
  const frozen = createFrozenState();
  const cleanups = new Set<ExitCleanup>();
  /** One Cycle; what the station shows, and what else is given to Auto. */
  const cycle = async (
    steps: RecordingStep[],
    extra: Partial<AutoRun> = {},
    spec: SaveSpec = SPEC
  ) => {
    const token = createCancellationToken();
    const replay = createReplayGame(recording(steps, [saveRead(dir, spec)]), {
      token,
    });
    const result = runAutoCycle({
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      settings: { letAutoBuyUpgrades: false, letAutoSetFires: false },
      overlay: createUpgradeOverlay(),
      memory: createAutoMemory(),
      frozen,
      log: deps.log,
      now: () => 5_000,
      trip,
      onExit: (cleanup) => {
        cleanups.add(cleanup);
        return () => cleanups.delete(cleanup);
      },
      ...extra,
    });
    return { replay, result };
  };
  /** One Run of a one-use mode; with no `spec` there is no Save. */
  const mode = (
    name: ManualMode,
    steps: RecordingStep[],
    spec: SaveSpec | null,
    extra: Partial<ModeRun> = {},
    /** What it plays on, instead of the Replay. */
    gameOf: (replay: { game: Game; input: RecordedInput[] }) => Game = ({
      game,
    }) => game
  ) => {
    const token = createCancellationToken();
    const replay = createReplayGame(
      recording(steps, spec === null ? [] : [saveRead(dir, spec)]),
      { token }
    );
    const result = runSushiMode({
      game: gameOf(replay),
      save: bindSave(spec === null ? noSave : replay.save, token),
      token,
      mode: name,
      log: deps.log,
      now: () => 5_000,
      trip,
      ...extra,
    });
    return { replay, result };
  };
  return {
    ...sim,
    state,
    logs,
    left,
    kept,
    trip,
    tripDeps,
    cycle,
    mode,
    frozen,
    cleanups,
  };
};

const summaries = (logs: readonly string[]): string[] =>
  logs.filter((line) => /sushi-auto: Cycle (done|failed|frozen) in/.test(line));

/** Fails in the town: the first ask is before the trip. */
const failingWith = (error: Error): Partial<AutoRun> => {
  let asked = 0;
  return {
    noGameStands: () =>
      ++asked === 1 ? Promise.resolve() : Promise.reject(error),
  };
};

describe("a Cycle that runs to its sleep", () => {
  test.each(["on", "off"] as const)(
    "is played in the town with AUTO off, and the character is home with AUTO %s before its summary",
    async (auto) => {
      const run = setUp({ auto });
      const seen: unknown[] = [];
      const { result, replay } = await run.cycle(DONE, {
        noGameStands: async () => {
          seen.push({ map: run.state.map, auto: run.state.auto });
        },
      });
      const { summary, work } = await result;
      expect(seen).toEqual([
        { map: HOME, auto },
        { map: TOWN, auto: "off" },
      ]);
      expect(replay.input).toEqual([cook]);
      expect(summary.result).toBe("done");
      expect(work).toEqual({ kind: "done" });
      expect(run.state).toMatchObject({
        map: HOME,
        auto,
        teleportedTo: [TOWN, HOME],
      });
      expect(run.left.get()).toBeNull();
      expect(summaries(run.logs)).toHaveLength(1);
      expect(run.logs.at(-1)).toBe(summaries(run.logs)[0]!);
    }
  );

  test("leaves a character whose own map is the town there", async () => {
    const run = setUp({ map: TOWN });
    const { result } = await run.cycle(DONE);
    expect((await result).summary.result).toBe("done");
    expect(run.state).toMatchObject({
      map: TOWN,
      auto: "on",
      teleportedTo: [],
    });
  });

  test("fails when the way home does, and the next one brings the character back", async () => {
    const run = setUp({ teleports: 1 });
    const { result } = await run.cycle(DONE);
    const { summary, work } = await result;
    expect(summary.result).toBe("failed");
    expect(work).toMatchObject({
      kind: "failed",
      why: expect.stringContaining("could not be brought back"),
    });
    expect(summaries(run.logs)).toHaveLength(1);
    expect(run.left.get()).toMatchObject({ home: HOME, auto: "on" });
  });
});

/** The next Cycle is due that long after this one. */
const dueIn = (ms: number): SushiPlanning => ({
  ...inPlacePlanning,
  answer: (async (request: never, token: never) => {
    const answer = await inPlacePlanning.answer(request, token);
    return (request as { kind: string }).kind === "next-steps"
      ? { ...(answer as object), nextCycleMinutes: ms / 60_000 }
      : answer;
  }) as SushiPlanning["answer"],
});

/** The Queue has nothing before the next Cycle. */
const next = (ms: number): Partial<AutoRun> => ({
  planning: dueIn(ms),
  beforeNextRun: () => null,
});

/** The Queue with an Auto of a made-up Script; `run` plays each of its Runs. */
const startAuto = (
  run: (
    mode: unknown,
    engine: QueueEngine,
    context: ScriptContext<unknown[]>
  ) => Promise<unknown>
) => {
  const SCRIPT = "station" as keyof ScriptMap;
  const engine = createQueueEngine({
    openRun: (id, options) =>
      openGameRun(
        { create: () => ({}) as Game, cancel: () => {} },
        id,
        options
      ),
    openProbeRun: () => {
      throw new Error("no Probes in this test");
    },
    emit: () => {},
    addNotice: () => {},
    isBlocked: () => false,
    transcript: { begin: () => {}, end: () => {} },
  });
  engine.registerScripts([
    defineScript<unknown[], unknown>({
      id: SCRIPT,
      name: SCRIPT,
      isAuto: isAutoMode,
      run: (context) => run(context.args[0], engine, context),
    }),
  ]);
  const { itemId } = engine.enqueue(SCRIPT, ["auto"]);
  const until = async (isIt: () => boolean): Promise<void> => {
    for (let waits = 0; waits < 200 && !isIt(); waits++) {
      await Bun.sleep(5);
    }
  };
  return { engine, itemId, until };
};

describe("between two Cycles", () => {
  const inTown = { map: TOWN, auto: "off", teleportedTo: [TOWN] };
  const RECORD = {
    character: CHARACTER,
    on: [TOWN],
    home: HOME,
    auto: "on",
  } as const;

  test.each([
    [0, "at once"],
    [STAY_IN_TOWN_MS, "in 5 min 0 s"],
  ])(
    "the character stays in the town for one due in %i ms",
    async (ms, due) => {
      const run = setUp();
      const { result, replay } = await run.cycle(DONE, next(ms));
      const { summary, work, nextRunAt } = await result;
      expect(work).toEqual({ kind: "done" });
      expect(nextRunAt).toBe(5_000 + ms);
      expect(replay.input).toEqual([cook]);
      expect(run.state).toMatchObject(inTown);
      expect(run.left.get()).toEqual({ ...RECORD, on: [TOWN] });
      expect(run.logs).toContain(
        `info: the character stays in Shimmerfin Grove: the next Cycle is due ${due}`
      );
      expect(summaries(run.logs)).toHaveLength(1);
      expect(summary.nextCycleWhy).toEndWith(
        "; the character stays in the town until then"
      );
    }
  );

  const isHome = (run: ReturnType<typeof setUp>): void => {
    expect(run.state).toMatchObject({ map: HOME, auto: "on" });
    expect(run.left.get()).toBeNull();
    expect(run.logs.join()).not.toContain("the character stays");
    expect(summaries(run.logs)).toHaveLength(1);
  };

  test("it comes home for one due later than that", async () => {
    const run = setUp();
    const { result } = await run.cycle(DONE, next(STAY_IN_TOWN_MS + 1000));
    await result;
    isHome(run);
  });

  test("it comes home when something in the Queue goes before, and the log says what", async () => {
    const run = setUp();
    const asked: number[] = [];
    const { result } = await run.cycle(DONE, {
      planning: dueIn(60_000),
      beforeNextRun: (at) => {
        asked.push(at);
        return "Research has its turn before it";
      },
    });
    await result;
    expect(asked).toEqual([65_000]);
    isHome(run);
    expect(run.logs.join("\n")).toContain(
      "the next Cycle is due in 1 min 0 s, but the character does not stay for it: Research has its turn before it"
    );
  });

  test("it comes home from a Run that the Queue does not run again", async () => {
    const run = setUp();
    const { result } = await run.cycle(DONE, { planning: dueIn(0) });
    await result;
    isHome(run);
  });

  test("a character whose own map is the town has AUTO on again", async () => {
    const run = setUp({ map: TOWN });
    const { result } = await run.cycle(DONE, next(0));
    expect((await result).summary.nextCycleWhy).not.toContain("stays");
    expect(run.state).toMatchObject({
      map: TOWN,
      auto: "on",
      teleportedTo: [],
    });
    expect(run.left.get()).toBeNull();
  });

  test.each(["on", "off"] as const)(
    "the Cycles after it make no trip out, and the last brings the character home with AUTO %s",
    async (auto) => {
      const run = setUp({ auto });
      for (let i = 0; i < 3; i++) {
        const { result } = await run.cycle(DONE, next(0));
        expect((await result).summary.result).toBe("done");
        expect(run.state).toMatchObject(inTown);
        expect(run.left.get()).toEqual({ ...RECORD, on: [TOWN], auto });
      }
      const { result } = await run.cycle(DONE, next(HONOURED_MS));
      await result;
      expect(run.state).toMatchObject({
        map: HOME,
        auto,
        teleportedTo: [TOWN, HOME],
      });
      expect(run.left.get()).toBeNull();
      expect(summaries(run.logs)).toHaveLength(4);
    }
  );

  test("a Cycle that fails after a stay brings the character home", async () => {
    const run = setUp();
    await (
      await run.cycle(DONE, next(0))
    ).result;
    const { result } = await run.cycle(MOVE_STAYS_ON, next(0));
    expect((await result).summary.result).toBe("failed");
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [TOWN, HOME],
    });
  });

  test.each([
    ["Frozen Frames", new FrozenFrames("nothing moves")],
    ["an unfinished Minehead game", new UnfinishedGameStands(true)],
    ["a stop", new OperationCancelledError()],
  ])(
    "after a stay %s sends no more input and keeps the record; the next Cycle brings it home",
    async (_name, error) => {
      const run = setUp();
      await (
        await run.cycle(DONE, next(0))
      ).result;
      const { result, replay } = await run.cycle([], failingWith(error));
      await result.catch(() => {});
      expect(replay.input).toEqual([]);
      expect(run.state).toMatchObject(inTown);
      expect(run.left.get()).toEqual({ ...RECORD, on: [TOWN] });

      await (
        await run.cycle(DONE)
      ).result;
      expect(run.state).toMatchObject({
        map: HOME,
        auto: "on",
        teleportedTo: [TOWN, HOME],
      });
    }
  );

  test.each(["on", "off"] as const)(
    "stop at home during a stay brings the character home at once, with AUTO %s, and the item is out",
    async (auto) => {
      const run = setUp({ auto });
      const played: unknown[] = [];
      const { engine, itemId, until } = startAuto(
        async (mode, _queue, { beforeNextRun }) => {
          played.push(mode);
          if (mode === "auto") {
            const { result } = await run.cycle(DONE, {
              planning: dueIn(60_000),
              beforeNextRun,
            });
            // The Cycle's own clock stands still.
            return { ...(await result), nextRunAt: Date.now() + 60_000 };
          }
          await bringLeftHome({ ...run.tripDeps, keepsWayHome: () => false });
          return undefined;
        }
      );
      await until(() => engine.get().queue[0]!.nextRunAt > Date.now());
      expect(run.state).toMatchObject(inTown);
      expect(run.left.get()).toEqual({ ...RECORD, on: [TOWN], auto });

      expect(endWithLastRun(engine, itemId, ["last"])).toBe(true);
      await until(() => engine.get().queue.length === 0);
      expect(engine.get().queue).toEqual([]);
      expect(played).toEqual(["auto", "last"]);
      expect(run.state).toMatchObject({
        map: HOME,
        auto,
        teleportedTo: [TOWN, HOME],
      });
      expect(run.left.get()).toBeNull();
    }
  );

  describe("the record on disk", () => {
    const file = join(dir, "left-character.json");
    let clock = 0;
    const appStart = (): LeftCharacter =>
      createLeftCharacter(
        createKeptStranded({ file: () => file, now: () => clock }),
        () => "sushi-1"
      );
    const onDisk = () =>
      JSON.parse(readFileSync(file, "utf8")) as {
        stranded: unknown;
        writtenAt: number;
      };

    test("an app end while the character stays: the next app start brings it home", async () => {
      const run = setUp({ left: appStart() });
      await (
        await run.cycle(DONE, next(0))
      ).result;
      expect(onDisk().stranded).toEqual(RECORD);

      const after = setUp({ map: TOWN, auto: "off", left: appStart() });
      await (
        await after.cycle(DONE)
      ).result;
      expect(after.state).toMatchObject({
        map: HOME,
        auto: "on",
        teleportedTo: [HOME],
      });
    });

    test("does not grow old while Cycles follow each other for more than 24 hours", async () => {
      clock = 1_800_000_000_000;
      const run = setUp({ left: appStart() });
      const HOURS = 6;
      for (let hour = 0; hour <= 30; hour += HOURS) {
        await (
          await run.cycle(DONE, next(0))
        ).result;
        expect(onDisk()).toMatchObject({ stranded: RECORD, writtenAt: clock });
        clock += HOURS * 3_600_000;
      }
      expect(run.state).toMatchObject(inTown);
      await (
        await run.cycle(DONE)
      ).result;
      expect(run.state).toMatchObject({ map: HOME, auto: "on" });
    });
  });
});

describe("a Cycle that fails", () => {
  test("in the station brings the character back, and says why in the step's own words", async () => {
    const run = setUp();
    const { result } = await run.cycle(MOVE_STAYS_ON);
    const { summary, work } = await result;
    expect(summary.result).toBe("failed");
    expect(work).toEqual({ kind: "failed", why: MOVE_WHY, mayTryAgain: true });
    expect(run.state).toMatchObject({ map: HOME, auto: "on" });
    expect(run.logs.join("\n")).toContain(
      `error: ${MOVE_WHY}. Bring the character back from`
    );
    expect(run.logs.join("\n")).not.toContain("error: MOVE.");
    expect(summaries(run.logs)).toHaveLength(1);
  });

  test("names both when the way home fails too", async () => {
    const run = setUp({ teleports: 1 });
    const { result } = await run.cycle(
      [],
      failingWith(new Error("the backend is gone"))
    );
    const { work } = await result;
    expect(work).toMatchObject({
      why: expect.stringMatching(
        /^the backend is gone; .*could not be brought back/
      ),
    });
  });

  test("turns MOVE mode off in the station, not on the character's own map", async () => {
    const run = setUp();
    const board = ["5 . # .", "."];
    const steps: RecordingStep[] = [
      {
        looks: [...readyLooks(), boardLook(board), fuelBarLook(4), firesLook()],
        input: gloveClick,
      },
      {
        looks: [gloveLook("on")],
        input: { op: "drag", start: slotPoint(15), end: slotPoint(2) },
      },
      { looks: [gloveLook("on")], input: gloveClick },
      { looks: [gloveLook("off")] },
    ];
    const { result, replay } = await run.cycle(
      steps,
      {},
      { ...SPEC, rows: board, upgrades: { 43: 1, 42: 1 } }
    );
    expect((await result).summary.result).toBe("failed");
    expect(replay.input.map(({ op }) => op)).toEqual([
      "click",
      "drag",
      "click",
    ]);
    // Nothing is left for the Run's end, when the station is closed.
    expect(run.cleanups.size).toBe(0);
    const text = run.logs.join("\n");
    expect(text.indexOf("the Run ended with MOVE on")).toBeGreaterThan(-1);
    expect(text.indexOf("the Run ended with MOVE on")).toBeLessThan(
      text.indexOf("Bring the character back")
    );
    expect(run.state.map).toBe(HOME);
  });
});

describe("a Cycle that ends where it is", () => {
  const isLeftInTown = (run: ReturnType<typeof setUp>): void => {
    expect(run.state).toMatchObject({
      map: TOWN,
      auto: "off",
      teleportedTo: [TOWN],
    });
    expect(run.left.get()).toMatchObject({ on: [TOWN], home: HOME });
    expect(run.logs.join("\n")).toMatch(
      /stopped with the character on .*: its own map is .*, and AUTO was on/
    );
    expect(run.logs.join("\n")).toContain(`AUTO was on. ${WAY_HOME_TEXT}`);
  };

  test("Frozen Frames send no input, and the next Cycle brings the character home", async () => {
    const run = setUp();
    const { result } = await run.cycle(
      [],
      failingWith(new FrozenFrames("nothing moves"))
    );
    const { summary } = await result;
    expect(summary.result).toBe("frozen");
    expect(summaries(run.logs)).toHaveLength(1);
    expect(run.frozen.waitMinutes).toBe(1);
    isLeftInTown(run);

    const next = await run.cycle(DONE);
    expect((await next.result).summary.result).toBe("done");
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [TOWN, HOME],
    });
    expect(run.left.get()).toBeNull();
  });

  test("an unfinished Minehead game that came during the trip", async () => {
    const run = setUp();
    const { result } = await run.cycle(
      [],
      failingWith(new UnfinishedGameStands(true))
    );
    expect((await result).summary.result).toBe("failed");
    isLeftInTown(run);
  });

  test.each([
    new OperationCancelledError(),
    new GameError("cancelled", "the Run was cancelled"),
  ])("a stop: %s", async (error) => {
    const run = setUp();
    const { result } = await run.cycle([], failingWith(error));
    await expect(result).rejects.toBeInstanceOf(OperationCancelledError);
    expect(summaries(run.logs)).toEqual([]);
    isLeftInTown(run);
  });
});

describe("no trip", () => {
  test("while an unfinished Minehead game stands: no input at all", async () => {
    const run = setUp();
    const { result, replay } = await run.cycle([], {
      noGameStands: () => Promise.reject(new UnfinishedGameStands(true)),
    });
    const { summary, work } = await result;
    expect(summary.result).toBe("failed");
    expect(work).toMatchObject({
      why: expect.stringContaining("an unfinished Minehead game stands"),
    });
    expect(run.input()).toEqual([]);
    expect(replay.input).toEqual([]);
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [],
    });
    expect(run.left.get()).toBeNull();
  });

  test("nor a way home of a Run that was cut off, when a game comes after the first ask", async () => {
    const run = setUp();
    const { deps } = run;
    const afterRestart = createAfterRestart({
      memories: [],
      latest: deps.save.latest,
      queue: () => [{ itemId: "sushi-1" }],
      log: deps.log,
      savedOf: () => ({
        character: CHARACTER,
        whereabouts: {
          currentMap: HOME,
          killsLeft: [],
          killsLeftOfAll: [],
          oasisOpen: true,
          riftOpen: true,
          carriesTeleportBane: false,
          isInForm: false,
        },
      }),
    });
    // As the Script's own: it asks for a game before it closes anything.
    const clearScreen = () => Promise.reject(new UnfinishedGameStands(true));
    const beforeMode = () =>
      afterRestart.beforeMode("sushi-1", { ...deps, clearScreen });
    (await beforeMode())?.wayHome?.leaves({
      character: CHARACTER,
      map: 253,
      end: 253,
      auto: "on",
      place: () => "the town",
    });
    afterRestart.cutOff("sushi-1", true);
    const keepWayHome = () => afterRestart.cutOff("sushi-1", true);
    const trip = createCycleTrip({
      ...deps,
      clearScreen,
      beforeMode,
      keepWayHome,
      savedOf: () => "not asked",
      left: run.left,
      awayFor: () => null,
    });
    const { result } = await run.cycle([], { trip });
    expect((await result).work).toMatchObject({
      why: expect.stringContaining("an unfinished Minehead game stands"),
    });
    expect(run.input()).toEqual([]);
    expect(afterRestart.keepsWayHome()).toBe(true);
  });

  const nothingDone = async (
    run: ReturnType<typeof setUp>,
    why: string,
    kind: "failed" | "away" = "failed"
  ): Promise<void> => {
    let asked = 0;
    const { result, replay } = await run.cycle([], {
      noGameStands: async () => {
        asked++;
      },
    });
    const { summary, work } = await result;
    expect(summary.result).toBe("failed");
    expect(work).toMatchObject({
      kind,
      why: expect.stringContaining(why),
    });
    // Only before the trip, not in the station.
    expect(asked).toBe(1);
    expect(replay.input).toEqual([]);
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [],
    });
  };

  const AWAY =
    "Research took the character off its map and brings it back first";
  test("while another Auto has the character: one warning says which", async () => {
    const run = setUp({ trip: { awayFor: () => AWAY } });
    run.frozen.waitMinutes = 2;
    await nothingDone(run, AWAY, "away");
    expect(run.input()).toEqual([]);
    expect(run.logs).toEqual([
      `warn: sushi-auto: no Cycle — ${AWAY}; nothing was played, looked at again in 5 min`,
    ]);
    // The next Cycle is still the first one after the freeze.
    expect(run.frozen.waitMinutes).toBe(2);
  });

  test("while a teleport would kill the character", () =>
    nothingDone(
      setUp({ whereabouts: { carriesTeleportBane: true } }),
      NO_TRIP_TEXT["teleport-bane"]
    ));

  test("while the map is not certain", async () => {
    const run = setUp();
    run.saveSays({ map: 253 });
    await nothingDone(run, "not certain");
  });

  test("while the game menu does not close: no TELEPORT", async () => {
    const run = setUp({ trip: { clearScreen: async () => false } });
    await nothingDone(
      run,
      "the character does not leave its map: the game menu is still open"
    );
    expect(run.input()).toEqual([]);
    expect(run.left.get()).toBeNull();
  });

  test("before a Save of the restarted game, and the way home is kept", async () => {
    const run = setUp({ trip: { beforeMode: async () => null } });
    await nothingDone(run, "no Save came since the game is back");
    expect(run.kept).toEqual(["way home"]);
    expect(run.input()).toEqual([]);
  });

  test("without a Save of the station", async () => {
    const run = setUp();
    const { result } = await run.cycle([], {
      save: { latest: () => null, waitForNewer: async () => null },
    });
    expect((await result).work).toMatchObject({
      why: expect.stringContaining("no Save yet"),
    });
    expect(run.input()).toEqual([]);
  });
});

describe("closeStation", () => {
  afterEach(() => {
    setSystemTime();
  });

  const ESCAPE = { op: "key", key: 27 } as const;
  const menuShut: RecordedLook = {
    op: "look",
    target: GAME_MENU,
    sightings: [],
  };
  const noMenu: RecordedLook = { ...menuShut, op: "waitFor" };
  const close = async (stays: number) => {
    const token = createCancellationToken();
    const steps: RecordingStep[] = [
      { looks: [menuShut], input: ESCAPE },
      ...Array.from({ length: CLOSE_TRIES }, (_, i): RecordingStep => ({
        looks: [
          noMenu,
          stationLook(i < stays ? "sushi-tab" : "closed"),
          menuShut,
        ],
        input: ESCAPE,
      })),
    ];
    const replay = createReplayGame(recording(steps), { token });
    const result = closeStation(replay.game, token, () => {});
    return { replay, result };
  };

  test("sends another Escape while the tabs still show", async () => {
    const { replay, result } = await close(1);
    expect(await result).toBe(true);
    expect(replay.input.map(({ op }) => op)).toEqual(["key", "key"]);
  });

  test("throws when the station stays open", async () => {
    const { result } = await close(CLOSE_TRIES);
    await expect(result).rejects.toThrow("still open");
  });

  test("answers false when the station is closed and the game menu stays open", async () => {
    const token = createCancellationToken();
    const menuOpen: RecordedLook = {
      op: "look",
      target: GAME_MENU,
      sightings: [{ point: { x: 887, y: 327 }, score: 1 }],
    };
    const replay = createReplayGame(
      recording([
        { looks: [menuOpen], input: ESCAPE },
        { looks: [menuOpen], input: ESCAPE },
        { looks: [menuOpen], input: ESCAPE },
        { looks: [menuOpen, stationLook("closed")] },
      ]),
      { token }
    );
    // Each look takes a second, so the waits for the menu are short
    let clock = Date.now();
    const game: Game = {
      ...replay.game,
      look: (async (target: Target) => {
        setSystemTime((clock += 1000));
        return replay.game.look(target);
      }) as Game["look"],
    };
    expect(await closeStation(game, token, () => {})).toBe(false);
    expect(replay.input.map(({ op }) => op)).toEqual(["key", "key", "key"]);
  });
});

describe("a one-use mode", () => {
  const PAIR = ["5 5 ."];
  const drag = {
    op: "drag",
    start: slotPoint(1),
    end: slotPoint(0),
  } as const;
  const MERGE: RecordingStep[] = [
    { looks: [...readyLooks(), boardLook(PAIR)], input: drag },
    { looks: [verifyLook(PAIR, [1, 0], VERIFY_TIMEOUT_MS, ["6 . ."])] },
  ];
  const PAIR_SPEC: SaveSpec = { rows: PAIR, highestTierEver: 5 };

  test("writes the record, plays in the town and brings the character home", async () => {
    const run = setUp();
    const seen: unknown[] = [];
    const { result, replay } = run.mode("merge", MERGE, PAIR_SPEC, {
      log: () => {
        const { map, auto } = run.state;
        seen.push({ map, auto, left: run.left.get() });
      },
    });
    await result;
    expect(replay.input).toEqual([expect.objectContaining(drag)]);
    expect(seen[0]).toMatchObject({
      map: TOWN,
      auto: "off",
      left: { on: [TOWN], home: HOME, auto: "on" },
    });
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [TOWN, HOME],
    });
    expect(run.left.get()).toBeNull();
  });

  test.each(["on", "off"] as const)(
    "started while the character stays between two Cycles, it brings it home with AUTO %s as before the first trip",
    async (auto) => {
      const run = setUp({ auto });
      await (
        await run.cycle(DONE, next(0))
      ).result;
      expect(run.state).toMatchObject({ map: TOWN, auto: "off" });
      const seen: unknown[] = [];
      const { result, replay } = run.mode("merge", MERGE, PAIR_SPEC, {
        log: () => seen.push(run.left.get()),
      });
      await result;
      expect(replay.input).toEqual([expect.objectContaining(drag)]);
      expect(seen[0]).toMatchObject({ on: [TOWN], home: HOME, auto });
      expect(run.state).toMatchObject({
        map: HOME,
        auto,
        teleportedTo: [TOWN, HOME],
      });
      expect(run.left.get()).toBeNull();
    }
  );

  test("keeps the record over a stop in the middle of its work", async () => {
    const run = setUp();
    const { result, replay } = run.mode(
      "merge",
      MERGE,
      PAIR_SPEC,
      {},
      ({ game, input }) => ({
        ...game,
        readSlots: async (...request) => {
          if (input.length > 0) {
            throw new GameError("cancelled", "the Run was cancelled");
          }
          return game.readSlots(...request);
        },
      })
    );
    await expect(result).rejects.toBeInstanceOf(OperationCancelledError);
    expect(replay.input).toEqual([expect.objectContaining(drag)]);
    expect(run.state).toMatchObject({
      map: TOWN,
      auto: "off",
      teleportedTo: [TOWN],
    });
    expect(run.left.get()).toMatchObject({ on: [TOWN], home: HOME });
    expect(run.logs.at(-1)).toContain(WAY_HOME_TEXT);
  });

  test("park with no Save makes no trip, as nothing says which map is the character's own", async () => {
    const run = setUp({
      trip: { save: bindSave(noSave, createCancellationToken()) },
    });
    const { result, replay } = run.mode("park", [], null);
    await expect(result).rejects.toThrow("there is no Save yet");
    expect(run.input()).toEqual([]);
    expect(replay.input).toEqual([]);
    expect(run.left.get()).toBeNull();
  });
});

test("stop at home during a Cycle that then fails with the character away: the last Run brings it home, and no other Cycle comes", async () => {
  // The way home of the Cycle finds its map closed.
  const closed = [HOME];
  const run = setUp({ closed });
  const played: unknown[] = [];
  const { engine, until } = startAuto(async (mode, queue) => {
    if (mode === "auto") {
      const [item] = queue.get().queue;
      endWithLastRun(queue, item!.itemId, ["last"]);
      const cycle = await (await run.cycle(DONE)).result;
      played.push([cycle.summary.result, run.state.map, run.left.get()]);
      return cycle;
    }
    closed.length = 0;
    await bringLeftHome({ ...run.tripDeps, keepsWayHome: () => false });
    played.push([mode, run.state.map, run.left.get()]);
    return undefined;
  });
  await until(() => engine.get().queue.length === 0);
  expect(played).toEqual([
    ["failed", TOWN, expect.objectContaining({ home: HOME, auto: "on" })],
    ["last", HOME, null],
  ]);
  expect(run.state.auto).toBe("on");
  expect(engine.get().queue).toEqual([]);
});
