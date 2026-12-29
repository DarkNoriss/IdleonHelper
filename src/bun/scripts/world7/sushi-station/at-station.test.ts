// The way of a Sushi Run to the World 7 town (ADR 0111, 0118): the world map and AUTO are the Research sim's, the station is a Recording.

import {
  afterAll,
  afterEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NO_TRIP_TEXT } from "@/shared/research/trip";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { RawJson } from "@/types/raw-json";
import type { Whereabouts } from "@/types/whereabouts";
import type { Game, Target } from "../../../game/game";
import { GameError } from "../../../game/protocol";
import type {
  RecordedInput,
  RecordedLook,
  RecordingStep,
} from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave, noSave } from "../../../save/run-save";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import { UnfinishedGameStands } from "../../_shared/unfinished-game";
import type { ExitCleanup } from "../../define-script";
import { GAME_MENU } from "../../game-nav/world-map";
import { createSim, type SimOptions } from "../research/testing/game-sim";
import { type AtStationDeps, atStation } from "./at-station";
import {
  COOK_BUTTON,
  COOK_WAIT_MS,
  type CookRun,
  createCookMemory,
  runCookRound,
} from "./cook";
import { CLOSE_TRIES, closeStation, GLOVE } from "./station";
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

const dir = mkdtempSync(join(tmpdir(), "sushi-trip-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const START = 251;
const TOWN = 300;
const CHARACTER = 2;

const cookClick = {
  op: "click",
  point: COOK_BUTTON,
  options: SUSHI_CLICK_OPTIONS,
} as const;
const gloveClick = { ...cookClick, point: GLOVE };

const B0 = ["5 . ."];
/** A Cook Run with one Cook that shows nothing. */
const DONE: RecordingStep[] = [
  {
    looks: [...readyLooks(), boardLook(B0), fuelBarLook(4), firesLook()],
    input: cookClick,
  },
  {
    looks: [verifyLook(B0, [1], COOK_WAIT_MS, B0, true), gloveLook("off")],
  },
];
/** MOVE mode does not go off. */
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
    trip?: Partial<AtStationDeps>;
  } = {}
) => {
  const sim = createSim(
    { map: START, rolls: 0, missing: [], ...given },
    ({ map }) => ({ data: { map } }) as unknown as RawJson
  );
  const { deps, state, logs } = sim;
  const cleanups = new Set<ExitCleanup>();
  const tripDeps: AtStationDeps = {
    game: deps.game,
    save: deps.save,
    log: deps.log,
    wait: deps.wait,
    now: deps.now,
    clearScreen: deps.clearScreen,
    onExit: (cleanup) => {
      cleanups.add(cleanup);
      return () => cleanups.delete(cleanup);
    },
    noGameStands: async () => {},
    savedOf: ({ save }) => ({
      character: CHARACTER,
      whereabouts: {
        currentMap: (save.data as unknown as { map: number }).map,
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
        ...given.whereabouts,
      },
    }),
    hasNewSave: async () => true,
    ...given.trip,
  };
  /** One Cook Run; what the station shows, and what else the way is given. */
  const cook = (
    steps: RecordingStep[],
    trip: Partial<AtStationDeps> = {},
    spec: SaveSpec = SPEC,
    /** What it plays on, instead of the Replay. */
    gameOf: (replay: { game: Game; input: RecordedInput[] }) => Game = ({
      game,
    }) => game
  ) => {
    const token = createCancellationToken();
    const replay = createReplayGame(recording(steps, [saveRead(dir, spec)]), {
      token,
    });
    // One game for the way and the station, as in the app: the exit cleanups
    // are given the way's.
    let isAtStation = false;
    const game = new Proxy(deps.game, {
      get: (way, key) =>
        Reflect.get(isAtStation ? replay.game : way, key) as unknown,
    });
    const result = atStation({ ...tripDeps, game, ...trip }, async (onExit) => {
      isAtStation = true;
      const run: CookRun = {
        game: gameOf(replay),
        save: bindSave(replay.save, token),
        token,
        settings: { letAutoSetFires: false },
        overlay: createUpgradeOverlay(),
        memory: createCookMemory(),
        log: deps.log,
        now: () => 5_000,
        onExit,
      };
      await runCookRound(run);
    });
    return { replay, result };
  };
  return {
    ...sim,
    state,
    logs,
    cook,
    cleanups,
  };
};

/** Fails in the town: the first ask is before the trip. */
const failingWith = (error: Error): Partial<AtStationDeps> => {
  let asked = 0;
  return {
    noGameStands: () =>
      ++asked === 1 ? Promise.resolve() : Promise.reject(error),
  };
};

describe("a Run that plays to its end", () => {
  test.each(["on", "off"] as const)(
    "is played in the town with AUTO off, whatever it was (%s), and the character stays there",
    async (auto) => {
      const run = setUp({ auto });
      const seen: unknown[] = [];
      const { result, replay } = run.cook(DONE, {
        noGameStands: async () => {
          seen.push({ map: run.state.map, auto: run.state.auto });
        },
      });
      await result;
      expect(seen).toEqual([
        { map: START, auto },
        { map: TOWN, auto: "off" },
      ]);
      expect(replay.input).toEqual([cookClick]);
      expect(run.state).toMatchObject({
        map: TOWN,
        auto: "off",
        teleportedTo: [TOWN],
      });
      expect(
        run.logs.filter((line) => line.includes("sushi-cook: done in"))
      ).toHaveLength(1);
    }
  );

  test("sends no TELEPORT when the character is in the town already", async () => {
    const run = setUp({ map: TOWN });
    await run.cook(DONE).result;
    expect(run.state).toMatchObject({
      map: TOWN,
      auto: "off",
      teleportedTo: [],
    });
  });

  test("an old Save does not stop it: the world map tells", async () => {
    const run = setUp();
    run.saveSays({ map: 253 });
    await run.cook(DONE).result;
    expect(run.state.map).toBe(TOWN);
  });
});

describe("a Run that fails", () => {
  test("in the station says why in the step's own words, and the character stays", async () => {
    const run = setUp();
    await expect(run.cook(MOVE_STAYS_ON).result).rejects.toThrow(MOVE_WHY);
    expect(run.state).toMatchObject({ map: TOWN, auto: "off" });
    expect(run.logs.join("\n")).toContain(MOVE_WHY);
  });

  test("turns MOVE mode off in the station, before it is closed", async () => {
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
    const { result, replay } = run.cook(
      steps,
      {},
      { ...SPEC, rows: board, upgrades: { 43: 1, 42: 1 } }
    );
    // The Recording ends after the drag: the Run fails there.
    await expect(result).rejects.toThrow();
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
      text.indexOf("the Run ends with the character on")
    );
  });
});

describe("a Run that ends where it is", () => {
  const isLeftInTown = (run: ReturnType<typeof setUp>): void => {
    expect(run.state).toMatchObject({
      map: TOWN,
      auto: "off",
      teleportedTo: [TOWN],
    });
    expect(run.logs.join("\n")).toContain(
      "stopped with the character on Shimmerfin Grove"
    );
  };

  test("Frozen Frames send no input, and the next Run plays on from there", async () => {
    const run = setUp();
    const frozen = run.cook([], failingWith(new FrozenFrames("nothing moves")));
    await expect(frozen.result).rejects.toBeInstanceOf(FrozenFrames);
    expect(frozen.replay.input).toEqual([]);
    isLeftInTown(run);

    await run.cook(DONE).result;
    expect(run.state).toMatchObject({
      map: TOWN,
      auto: "off",
      teleportedTo: [TOWN],
    });
  });

  test("an unfinished Minehead game that came during the trip", async () => {
    const run = setUp();
    const { result, replay } = run.cook(
      [],
      failingWith(new UnfinishedGameStands(true))
    );
    await expect(result).rejects.toBeInstanceOf(UnfinishedGameStands);
    expect(replay.input).toEqual([]);
    isLeftInTown(run);
  });

  test("a stop in the middle of the work: no more input", async () => {
    const run = setUp();
    const { result, replay } = run.cook(DONE, {}, SPEC, ({ game, input }) => ({
      ...game,
      readSlots: async (...request) => {
        if (input.length > 0) {
          throw new GameError("cancelled", "the Run was cancelled");
        }
        return game.readSlots(...request);
      },
    }));
    await expect(result).rejects.toBeInstanceOf(OperationCancelledError);
    expect(replay.input).toEqual([cookClick]);
    isLeftInTown(run);
  });
});

describe("no trip", () => {
  const nothingDone = async (
    run: ReturnType<typeof setUp>,
    why: string,
    trip: Partial<AtStationDeps> = {}
  ): Promise<void> => {
    const { result, replay } = run.cook([], trip);
    await expect(result).rejects.toThrow(why);
    expect(replay.input).toEqual([]);
    expect(run.state).toMatchObject({
      map: START,
      auto: "on",
      teleportedTo: [],
    });
  };

  test("while an unfinished Minehead game stands: no input at all", async () => {
    const run = setUp();
    await nothingDone(run, "an unfinished Minehead game stands", {
      noGameStands: () => Promise.reject(new UnfinishedGameStands(true)),
    });
    expect(run.input()).toEqual([]);
  });

  test("while a teleport would kill the character", () =>
    nothingDone(
      setUp({ whereabouts: { carriesTeleportBane: true } }),
      NO_TRIP_TEXT["teleport-bane"]
    ));

  test("while the game menu does not close: no TELEPORT", async () => {
    const run = setUp();
    await nothingDone(
      run,
      "the character does not leave its map: the game menu is still open",
      { clearScreen: async () => false }
    );
    expect(run.input()).toEqual([]);
  });

  test("before a Save of the restarted game", async () => {
    const run = setUp();
    await nothingDone(run, "no Save came since the game is back", {
      hasNewSave: async () => false,
    });
    expect(run.input()).toEqual([]);
  });

  test("with no Save at all, as nothing says whether a TELEPORT is safe", async () => {
    const run = setUp();
    await nothingDone(run, "there is no Save yet", {
      save: bindSave(noSave, createCancellationToken()),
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
