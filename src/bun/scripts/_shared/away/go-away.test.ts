// The way off the character's map and back (#749): AUTO is named as read and
// as left, and a trip does not start from a screen that could not be cleared.
// The world map and AUTO are the Research sim's.

import { describe, expect, test } from "bun:test";
import { townOf } from "../../../../shared/research/world-map";
import type { RawJson } from "../../../../types/raw-json";
import type { Game, Targets } from "../../../game/game";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import {
  createSim,
  seeWayHome,
  type SimOptions,
  type SimState,
} from "../../world7/research/testing/game-sim";
import { type Away, goAway, type Journey, type Stranded } from "./go-away";

const HOME = 305;
const TOWN = townOf(7);
const CHARACTER = 2;

const setUp = (
  given: Partial<SimOptions> & {
    stranded?: Stranded;
    /** Whether the game menu closes, by how often it was asked, from 1. */
    closes?: (nth: number, map: number) => boolean;
    /** Whether a look at AUTO sees the game menu too. */
    menuShows?: (state: SimState) => boolean;
  } = {}
) => {
  const {
    stranded = null,
    closes = () => true,
    menuShows = () => false,
    ...options
  } = given;
  const sim = createSim(
    { map: HOME, rolls: 0, missing: [], ...options },
    () => ({ data: {} }) as unknown as RawJson
  );
  const { deps, state } = sim;
  const { clearScreen } = deps;
  let cleared = 0;
  deps.clearScreen = async () => {
    await clearScreen();
    return closes(++cleared, state.map);
  };
  const { look } = deps.game;
  deps.game.look = (async (targets: Targets) => {
    const seen = await look(targets);
    return "menu" in seen && menuShows(state)
      ? { ...seen, menu: [{ point: { x: 887, y: 327 }, score: 1 }] }
      : seen;
  }) as Game["look"];
  const way = seeWayHome(deps);
  const records: (Stranded | null)[] = [];
  const seen: string[] = [];
  const journey: Journey = {
    character: CHARACTER,
    whereabouts: () => ({
      currentMap: state.map,
      killsLeft: [],
      killsLeftOfAll: [],
      oasisOpen: true,
      riftOpen: true,
      carriesTeleportBane: false,
      isInForm: false,
    }),
    newerSave: async () => false,
    stranded,
    onStranded: (record) => void records.push(record),
    sawAuto: (when, auto) => void seen.push(`${when} ${auto}`),
  };
  let worked = 0;
  return {
    ...sim,
    way,
    records,
    seen,
    autoLines: () => sim.logs.filter((line) => line.startsWith("info: AUTO ")),
    cleared: () => cleared,
    worked: () => worked,
    go: (last: (away: Away) => Promise<void> = async () => {}) =>
      goAway(deps, journey, async (away) => {
        await away.goToTown();
        worked++;
        await last(away);
      }),
  };
};

describe("AUTO is named as read and as left", () => {
  test.each(["on", "off"] as const)("%s before the trip", async (auto) => {
    const run = setUp({ auto });
    expect(await run.go()).toBeNull();
    expect(run.state).toMatchObject({ map: HOME, auto });
    expect(run.autoLines()).toEqual([
      `info: AUTO is ${auto} before the trip`,
      `info: AUTO was ${auto} before the trip, and is left ${auto}`,
    ]);
    expect(run.seen).toEqual([`before ${auto}`, `after ${auto}`]);
  });

  test("a character an earlier Run left: as read now, and as it was before that Run", async () => {
    const run = setUp({
      map: TOWN,
      auto: "off",
      stranded: { character: CHARACTER, on: [TOWN], home: HOME, auto: "on" },
    });
    expect(await run.go()).toBeNull();
    expect(run.state).toMatchObject({ map: HOME, auto: "on" });
    expect(run.autoLines()).toEqual([
      "info: AUTO is off before the trip",
      "info: AUTO was off before the trip, and is left on, as it was before the earlier Run",
    ]);
    expect(run.seen).toEqual(["before off", "after on"]);
  });
});

describe("a character on its own map with the record of an earlier Run (#759)", () => {
  const UNMARKED: Stranded = {
    character: CHARACTER,
    on: [TOWN],
    home: HOME,
    auto: "on",
  };
  const LEFT: Stranded = { ...UNMARKED, gameRestarted: true };
  const SET_BACK = "before the Game restart";

  test.each([
    ["on", "off"],
    ["off", "on"],
  ] as const)(
    "after a Game restart AUTO is set back %s",
    async (auto, reads) => {
      const run = setUp({ auto: reads, stranded: { ...LEFT, auto } });
      expect(await run.go()).toBeNull();
      expect(run.state).toMatchObject({ map: HOME, auto });
      expect(run.autoLines()).toEqual([
        `info: AUTO was ${auto} before the Game restart: set back`,
        `info: AUTO is ${auto} before the trip`,
        `info: AUTO was ${auto} before the trip, and is left ${auto}`,
      ]);
      expect(run.records[0]).toBeNull();
      expect(run.records.at(-1)).toBeNull();
    }
  );

  test("a click on AUTO that is lost is sent again", async () => {
    const run = setUp({ auto: "off", stranded: LEFT, lostAutoClicks: 1 });
    expect(await run.go()).toBeNull();
    expect(run.state.auto).toBe("on");
    expect(run.logs.join()).toContain(SET_BACK);
  });

  test("AUTO that is as it was is left alone", async () => {
    const run = setUp({ auto: "on", stranded: LEFT });
    expect(await run.go()).toBeNull();
    expect(run.state.auto).toBe("on");
    expect(run.logs.join()).not.toContain(SET_BACK);
    expect(run.records[0]).toBeNull();
  });

  test.each([
    ["no Game restart came", HOME, UNMARKED],
    ["it stands on another map", 251, LEFT],
    [
      "the record is another character's",
      HOME,
      { ...LEFT, character: CHARACTER + 1 },
    ],
  ] as const)(
    "AUTO is left as it reads when %s",
    async (_why, map, stranded) => {
      const run = setUp({ map, auto: "off", stranded });
      expect(await run.go()).toBeNull();
      expect(run.state).toMatchObject({ map, auto: "off" });
      expect(run.logs.join()).not.toContain(SET_BACK);
      expect(run.records[0]).toBeNull();
      expect(run.seen).toEqual(["before off", "after off"]);
    }
  );

  test("under the game menu AUTO is not clicked: the log says what it was, and the record is dropped", async () => {
    const run = setUp({ auto: "off", stranded: LEFT, menuShows: () => true });
    await expect(run.go()).rejects.toThrow("the game menu is open");
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "off",
      teleportedTo: [],
    });
    expect(run.logs.filter((line) => line.startsWith("warn"))).toEqual([
      expect.stringMatching(
        /AUTO was on before the Game restart and could not be set back: .*the game menu is open.*Turn AUTO on yourself/
      ),
    ]);
    expect(run.records).toEqual([null]);
  });

  test("a stop before AUTO was seen to be set back keeps the record", async () => {
    const run = setUp({
      auto: "off",
      stranded: LEFT,
      menuShows: ({ auto }) => {
        if (auto === "on") {
          throw new OperationCancelledError();
        }
        return false;
      },
    });
    await expect(run.go()).rejects.toThrow(OperationCancelledError);
    expect(run.records).toEqual([]);
  });
});

describe("a game menu that does not close", () => {
  const STAYS = "the game menu is still open";

  test("before the trip: no TELEPORT, no click on AUTO, no record", async () => {
    const run = setUp({ closes: () => false });
    await expect(run.go()).rejects.toThrow(STAYS);
    expect(run.cleared()).toBe(1);
    expect(run.input()).toEqual([]);
    expect(run.state).toMatchObject({ map: HOME, auto: "on" });
    expect(run.worked()).toBe(0);
    expect(run.seen).toEqual([]);
    expect(run.records).toEqual([]);
    expect(run.way.left).toEqual([]);
  });

  const LEFT_IN_TOWN = {
    stranded: { character: CHARACTER, on: [TOWN], home: HOME, auto: "on" },
    closes: () => false,
  } satisfies Parameters<typeof setUp>[0];

  test("a character an earlier Run left is brought home all the same", async () => {
    const run = setUp({ ...LEFT_IN_TOWN, map: TOWN, auto: "off" });
    expect(await run.go()).toBeNull();
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [HOME],
    });
    expect(run.records.at(-1)).toBeNull();
  });

  test("a character that was moved home since leaves for no trip", async () => {
    const run = setUp(LEFT_IN_TOWN);
    await expect(run.go()).rejects.toThrow(STAYS);
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [],
    });
    expect(run.worked()).toBe(0);
  });

  test("with AUTO off for the trip already: no TELEPORT, and AUTO is put back", async () => {
    // The map is made sure of by two of them, the 3rd is before the TELEPORT
    const run = setUp({ closes: (nth) => nth < 3 });
    await expect(run.go()).rejects.toThrow(STAYS);
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [],
    });
    expect(run.worked()).toBe(0);
    expect(run.records.at(-1)).toBeNull();
    expect(run.way.isBack).toBe(true);
  });

  test("away from its map: the character is brought home all the same", async () => {
    const run = setUp({ closes: (_nth, map) => map === HOME });
    expect(await run.go()).toBeNull();
    expect(run.worked()).toBe(1);
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "on",
      teleportedTo: [TOWN, HOME],
    });
    expect(run.records.at(-1)).toBeNull();
  });
});

describe("AUTO that cannot be told for the game menu", () => {
  const TOLD = "AUTO cannot be told: the game menu is open";
  const KEPT = { character: CHARACTER, home: HOME, auto: "on" };
  const warnings = ({ logs }: ReturnType<typeof setUp>) =>
    logs.filter((line) => line.startsWith("warn"));

  test("once the character is home: the log says what it was, and the Run fails", async () => {
    const run = setUp({
      menuShows: ({ teleportedTo }) => teleportedTo.length === 2,
    });
    await expect(run.go()).rejects.toThrow(TOLD);
    expect(run.state).toMatchObject({ map: HOME, auto: "off" });
    expect(warnings(run)).toEqual([
      expect.stringMatching(
        /AUTO was on before the trip and could not be set back: AUTO cannot be told: the game menu is open.*Turn AUTO on yourself/
      ),
    ]);
    expect(run.seen).toEqual(["before on"]);
    // The next Run sets it, where a record is kept
    expect(run.records.at(-1)).toMatchObject(KEPT);
  });

  test("a character an earlier Run left comes home without a trip, and the log says what AUTO was", async () => {
    const run = setUp({
      map: TOWN,
      auto: "off",
      stranded: { character: CHARACTER, on: [TOWN], home: HOME, auto: "on" },
      closes: () => false,
      menuShows: () => true,
    });
    await expect(run.go()).rejects.toThrow(TOLD);
    expect(run.state).toMatchObject({
      map: HOME,
      auto: "off",
      teleportedTo: [HOME],
    });
    expect(run.worked()).toBe(0);
    expect(run.logs.join()).toContain("AUTO could not be told before");
    expect(warnings(run)).toEqual([
      expect.stringContaining(
        "AUTO was on before the earlier Run and could not be set back"
      ),
    ]);
    expect(run.seen).toEqual([]);
    expect(run.records.at(-1)).toMatchObject(KEPT);
  });
});

describe("work that says the character stays (#758)", () => {
  const LEFT = { character: CHARACTER, on: [TOWN], home: HOME, auto: "on" };
  const said: boolean[] = [];
  const stays = async (away: Away): Promise<void> => {
    said.push(away.stays("more comes at once"));
  };

  test("ends the Run where it stands, with the record and the way home kept", async () => {
    said.length = 0;
    const run = setUp();
    expect(await run.go(stays)).toBeNull();
    expect(said).toEqual([true]);
    expect(run.state).toMatchObject({
      map: TOWN,
      auto: "off",
      teleportedTo: [TOWN],
    });
    expect(run.records.at(-1)).toEqual(LEFT as Stranded);
    expect(run.seen).toEqual(["before on"]);
    expect(run.logs.at(-1)).toBe(
      "info: the character stays in Shimmerfin Grove: more comes at once"
    );
  });

  test("comes home when the work fails after it", async () => {
    const run = setUp();
    await expect(
      run.go(async (away) => {
        away.stays("more comes at once");
        throw new Error("a click was lost");
      })
    ).rejects.toThrow("a click was lost");
    expect(run.state).toMatchObject({ map: HOME, auto: "on" });
    expect(run.records.at(-1)).toBeNull();
  });

  test("changes nothing where the Run ends anyway: AUTO is set back", async () => {
    said.length = 0;
    const run = setUp({ map: TOWN });
    expect(await run.go(stays)).toBeNull();
    expect(said).toEqual([false]);
    expect(run.state).toMatchObject({ map: TOWN, auto: "on" });
    expect(run.records.at(-1)).toBeNull();
    expect(run.logs.join()).not.toContain("the character stays");
  });
});
