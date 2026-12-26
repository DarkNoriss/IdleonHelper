// The way home with no Cycle (#753, ADR 0117), on the Research sim's world map
// and AUTO.

import { describe, expect, test } from "bun:test";
import { NO_TRIP_TEXT } from "@/shared/research/trip";
import type { RawJson } from "@/types/raw-json";
import type { Whereabouts } from "@/types/whereabouts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { createAfterRestart } from "../../_shared/away/after-restart";
import { createLeftCharacter } from "../../_shared/away/left-character";
import { createSim, type SimOptions } from "../research/testing/game-sim";
import { bringLeftHome, type BringHomeDeps } from "./bring-home";
import { WAY_HOME_TEXT } from "./trip";

const HOME = 251;
const ELSEWHERE = 253;
const TOWN = 300;
const CHARACTER = 2;

const setUp = (
  given: Partial<SimOptions> & {
    whereabouts?: Partial<Whereabouts>;
    home?: Partial<BringHomeDeps>;
    /** The character in play. */
    character?: number;
    leftAuto?: "on" | "off";
    nothingLeft?: boolean;
  } = {}
) => {
  const sim = createSim(
    { map: TOWN, auto: "off", rolls: 0, missing: [], ...given },
    ({ map }) => ({ data: { map } }) as unknown as RawJson
  );
  const { deps } = sim;
  const left = createLeftCharacter();
  if (given.nothingLeft !== true) {
    left.set({
      character: CHARACTER,
      on: [TOWN],
      home: HOME,
      auto: given.leftAuto ?? "on",
    });
  }
  const kept: string[] = [];
  const bring = () =>
    bringLeftHome({
      game: deps.game,
      save: deps.save,
      log: deps.log,
      wait: deps.wait,
      now: deps.now,
      clearScreen: deps.clearScreen,
      savedOf: ({ save }) => ({
        character: given.character ?? CHARACTER,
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
      keepsWayHome: () => false,
      awayFor: () => null,
      ...given.home,
    });
  return { ...sim, left, kept, bring };
};

describe("a character that was left in the town", () => {
  test.each(["on", "off"] as const)(
    "is brought to its own map with AUTO %s, and the record is gone",
    async (leftAuto) => {
      const run = setUp({ leftAuto });
      await run.bring();
      expect(run.state).toMatchObject({
        map: HOME,
        auto: leftAuto,
        teleportedTo: [HOME],
      });
      expect(run.left.get()).toBeNull();
    }
  );

  test("also when the Save still has it at home", async () => {
    const run = setUp();
    run.saveSays({ map: HOME });
    await run.bring();
    expect(run.state).toMatchObject({ map: HOME, auto: "on" });
    expect(run.left.get()).toBeNull();
  });

  test("keeps its record when no teleport works", async () => {
    const run = setUp({ teleports: 0 });
    await expect(run.bring()).rejects.toThrow("could not be brought back");
    expect(run.left.get()).toMatchObject({ home: HOME, auto: "on" });
  });

  test("keeps it over a stop, which sends no more and names the way home", async () => {
    let isStopped = false;
    const run = setUp({
      onCall: (op, { teleportedTo }) => {
        if (op === "look" && teleportedTo.length > 0) {
          isStopped = true;
          throw new OperationCancelledError();
        }
      },
    });
    await expect(run.bring()).rejects.toBeInstanceOf(OperationCancelledError);
    expect(isStopped).toBe(true);
    expect(run.left.get()).toMatchObject({ home: HOME, auto: "on" });
    expect(run.logs.at(-1)).toContain("stopped with the character on");
    expect(run.logs.at(-1)).toContain(WAY_HOME_TEXT);
  });
});

test("a character that a Game restart put on its own map gets its AUTO back", async () => {
  const run = setUp({ map: HOME });
  await run.bring();
  expect(run.state).toMatchObject({ map: HOME, auto: "on", teleportedTo: [] });
  expect(run.left.get()).toBeNull();
});

test.each([{ carriesTeleportBane: true }, { isInForm: true }])(
  "there it needs no teleport, so what forbids one does not matter: %j",
  async (whereabouts) => {
    const run = setUp({ map: HOME, whereabouts });
    await run.bring();
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [],
    });
    expect(run.left.get()).toBeNull();
  }
);

test("there the record stays while AUTO does not take a click", async () => {
  const run = setUp({ map: HOME, lostAutoClicks: 100 });
  await expect(run.bring()).rejects.toThrow("AUTO could not be turned on");
  expect(run.left.get()).toMatchObject({ home: HOME, auto: "on" });
});

test("a stop there keeps the record, and says what AUTO was", async () => {
  const run = setUp({
    map: HOME,
    onCall: (op) => {
      // The only click there is the one on AUTO.
      if (op === "click") {
        throw new OperationCancelledError();
      }
    },
  });
  await expect(run.bring()).rejects.toBeInstanceOf(OperationCancelledError);
  expect(run.state).toMatchObject({ map: HOME, auto: "off" });
  expect(run.left.get()).toMatchObject({ home: HOME, auto: "on" });
  expect(run.logs.at(-1)).toMatch(
    /^warn: stopped with the character on .*AUTO was on/
  );
  expect(run.logs.at(-1)).toContain(WAY_HOME_TEXT);
});

test("a character that was moved since stays there, with AUTO as it is", async () => {
  const run = setUp({ map: ELSEWHERE });
  await run.bring();
  expect(run.state).toMatchObject({
    map: ELSEWHERE,
    auto: "off",
    teleportedTo: [],
  });
  expect(run.left.get()).toBeNull();
  expect(run.logs.at(-1)).toMatch(/^warn: .*it stays there/);
});

describe("nothing is sent", () => {
  test("with no record", async () => {
    const run = setUp({ nothingLeft: true });
    await run.bring();
    expect(run.input()).toEqual([]);
    expect(run.logs).toEqual([
      "info: nothing to bring home: no character was left off its map",
    ]);
  });

  test.each<[string, Parameters<typeof setUp>[0], string]>([
    [
      "with another character in play",
      { character: 5 },
      "another character is in play",
    ],
    [
      "while another Auto has it",
      { home: { awayFor: () => "Research took it" } },
      "Research took it",
    ],
    [
      "before a Save of the restarted game",
      { home: { beforeMode: async () => null } },
      "no Save came since the game is back",
    ],
  ])("%s, and the record stays", async (_, given, why) => {
    const run = setUp(given);
    await expect(run.bring()).rejects.toThrow(why);
    expect(run.input()).toEqual([]);
    expect(run.left.get()).toMatchObject({ on: [TOWN], home: HOME });
  });
});

test("no TELEPORT while one would kill the character, and the record stays", async () => {
  const run = setUp({ whereabouts: { carriesTeleportBane: true } });
  await expect(run.bring()).rejects.toThrow(NO_TRIP_TEXT["teleport-bane"]);
  expect(run.state.teleportedTo).toEqual([]);
  expect(run.left.get()).toMatchObject({ home: HOME });
});

test("the way home of a Run that was cut off is followed, also with no record", async () => {
  const home: Partial<BringHomeDeps> = {};
  const run = setUp({ nothingLeft: true, home });
  const { deps } = run;
  const afterRestart = createAfterRestart({
    memories: [],
    latest: deps.save.latest,
    queue: () => [{ itemId: "sushi-1" }],
    log: deps.log,
    savedOf: () => ({
      character: CHARACTER,
      whereabouts: {
        currentMap: TOWN,
        killsLeft: [],
        killsLeftOfAll: [],
        oasisOpen: true,
        riftOpen: true,
        carriesTeleportBane: false,
        isInForm: false,
      },
    }),
  });
  home.keepsWayHome = afterRestart.keepsWayHome;
  home.beforeMode = () => afterRestart.beforeMode("sushi-1", deps);
  const before = await afterRestart.beforeMode("sushi-1", deps);
  before!.wayHome!.leaves({
    character: CHARACTER,
    map: HOME,
    end: HOME,
    auto: "on",
    place: () => "the town",
  });
  afterRestart.cutOff("sushi-1", true);

  await run.bring();
  expect(run.state).toMatchObject({
    map: HOME,
    auto: "on",
    teleportedTo: [HOME],
  });
  expect(afterRestart.keepsWayHome()).toBe(false);
});
