// The one way to the place of a Script's work (ADR 0111): no TELEPORT that is
// not needed, AUTO off before the work, and nothing after it but the panels. The
// world map and AUTO are the Research sim's.

import { describe, expect, test } from "bun:test";
import { townOf } from "../../../../shared/world-map/maps";
import type { RawJson } from "../../../../types/raw-json";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { Game, Targets } from "../../../game/game";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { TELEPORT_BUTTON } from "../../game-nav/world-map";
import {
  createSim,
  type SimOptions,
  type SimState,
} from "../../world7/research/testing/game-sim";
import { type Away, goAway, type Journey } from "./go-away";

const START = 305;
const TOWN = townOf(7);

const setUp = (
  given: Partial<SimOptions> & {
    /** Whether the game menu closes, by how often it was asked, from 1. */
    closes?: (nth: number) => boolean;
    /** Whether a look at AUTO sees the game menu too. */
    menuShows?: (state: SimState) => boolean;
    whereabouts?: Partial<Whereabouts>;
    autoOff?: Journey["autoOff"];
    work?: (away: Away) => Promise<void>;
  } = {}
) => {
  const {
    closes = () => true,
    menuShows = () => false,
    whereabouts,
    autoOff,
    work = async () => {},
    ...options
  } = given;
  const sim = createSim(
    { map: START, rolls: 0, missing: [], ...options },
    () => ({ data: {} }) as unknown as RawJson
  );
  const { deps, state } = sim;
  const { clearScreen } = deps;
  let cleared = 0;
  deps.clearScreen = async () => {
    await clearScreen();
    return closes(++cleared);
  };
  const { look } = deps.game;
  deps.game.look = (async (targets: Targets) => {
    const seen = await look(targets);
    return "menu" in seen && menuShows(state)
      ? { ...seen, menu: [{ point: { x: 887, y: 327 }, score: 1 }] }
      : seen;
  }) as Game["look"];
  /** The game as each work found it. */
  const worked: Pick<SimState, "map" | "auto">[] = [];
  return {
    ...sim,
    worked,
    cleared: () => cleared,
    go: () =>
      goAway(
        deps,
        {
          ...(autoOff === undefined ? {} : { autoOff }),
          whereabouts: {
            currentMap: state.map,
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
            ...whereabouts,
          },
        },
        async (away) => {
          await away.goToTown();
          worked.push({ map: state.map, auto: state.auto });
          await work(away);
        }
      ),
  };
};

describe("AUTO is off before the work, and nothing turns it on again", () => {
  test.each([
    [START, "on", "AUTO was on: turned off"],
    [START, "off", "AUTO is off already"],
    [TOWN, "on", "AUTO was on: turned off"],
    [TOWN, "off", "AUTO is off already"],
  ] as const)("from map %d with AUTO %s", async (map, auto, said) => {
    const run = setUp({ map, auto });
    await run.go();
    expect(run.worked).toEqual([{ map: TOWN, auto: "off" }]);
    expect(run.state).toMatchObject({
      map: TOWN,
      auto: "off",
      teleportedTo: map === TOWN ? [] : [TOWN],
    });
    expect(run.logs.filter((line) => line.includes("info: AUTO "))).toEqual([
      `info: ${said}`,
    ]);
    expect(run.logs.at(-1)).toContain(
      "the character stays on Shimmerfin Grove"
    );
  });

  test.each([
    [undefined, "on", [TOWN]],
    ["on-arrival", "on", [TOWN]],
    ["before-teleport", "off", [START]],
  ] as const)(
    "the order %p: the TELEPORT goes with AUTO %s",
    async (autoOff, auto, seenOn) => {
      const run = setUp(autoOff === undefined ? {} : { autoOff });
      const { look } = run.deps.game;
      const looks: number[] = [];
      run.deps.game.look = (async (targets: Targets) => {
        if ("menu" in targets && "on" in targets) {
          looks.push(run.state.map);
        }
        return look(targets);
      }) as Game["look"];
      const autoAtTeleport: string[] = [];
      const { click } = run.deps.game;
      run.deps.game.click = async (...args) => {
        const { map, auto } = run.state;
        await click(...args);
        if (run.state.map !== map) {
          autoAtTeleport.push(auto);
        }
      };
      await run.go();
      expect(autoAtTeleport).toEqual([auto]);
      expect(looks.length).toBeGreaterThan(0);
      // AUTO is looked at in one place only: once a Run.
      expect(new Set(looks)).toEqual(new Set(seenOn));
      expect(run.worked).toEqual([{ map: TOWN, auto: "off" }]);
    }
  );

  test("once a Run, whatever maps the work goes to", async () => {
    const run = setUp({
      work: async ({ go }) => {
        await go(311);
        await go(TOWN);
      },
    });
    await run.go();
    expect(run.state.teleportedTo).toEqual([TOWN, 311, TOWN]);
    expect(
      run.logs.filter((line) => line.startsWith("info: AUTO "))
    ).toHaveLength(1);
  });

  test("not to be told for the game menu: the Run fails before the work", async () => {
    const run = setUp({ menuShows: () => true });
    await expect(run.go()).rejects.toThrow(
      "AUTO cannot be told: the game menu is open"
    );
    expect(run.worked).toEqual([]);
    expect(run.state).toMatchObject({ map: TOWN, auto: "on" });
  });
});

test("a TELEPORT that does nothing: the work looks for its way in all the same", async () => {
  const run = setUp({ teleports: 0 });
  await run.go();
  expect(run.worked).toEqual([{ map: START, auto: "off" }]);
  expect(run.logs.join("\n")).toContain("warn: ");
});

test("a TELEPORT that does nothing is not taken for an arrival when the open world map no longer reads (#810)", async () => {
  const run = setUp({ teleports: 0 });
  const { readText } = run.deps.game;
  run.deps.game.readText = async (request) => {
    const read = await readText(request);
    const isSent = run.calls.some(
      (call) => call.op === "click" && call.point === TELEPORT_BUTTON
    );
    return isSent ? { ...read, text: read.text.replace("mm", "m?") } : read;
  };
  await run.go();
  expect(run.logs.join("\n")).toContain("TELEPORT did not take the character");
  expect(run.logs.at(-1)).toContain("by the Save");
});

test.each([{ carriesTeleportBane: true }, { isInForm: true }])(
  "a character that cannot teleport works only in the town: %j",
  async (whereabouts) => {
    const away = setUp({ whereabouts });
    await expect(away.go()).rejects.toThrow();
    expect(away.worked).toEqual([]);
    expect(away.state).toMatchObject({
      map: START,
      auto: "on",
      teleportedTo: [],
    });
    const town = setUp({ whereabouts, map: TOWN });
    await town.go();
    expect(town.worked).toHaveLength(1);
  }
);

describe("a game menu that does not close (#749)", () => {
  const STAYS = "the game menu is still open";

  test("at the start: no TELEPORT and no click on AUTO", async () => {
    const run = setUp({ closes: () => false });
    await expect(run.go()).rejects.toThrow(STAYS);
    expect(run.cleared()).toBe(1);
    expect(run.input()).toEqual([]);
    expect(run.state).toMatchObject({ map: START, auto: "on" });
    expect(run.worked).toEqual([]);
  });

  test("before the TELEPORT: none is sent", async () => {
    const run = setUp({ closes: (nth) => nth < 2 });
    await expect(run.go()).rejects.toThrow(STAYS);
    expect(run.state).toMatchObject({ map: START, teleportedTo: [] });
    expect(run.worked).toEqual([]);
  });
});

describe("work that fails", () => {
  test("has its panels closed, and its own reason is the Run's", async () => {
    const run = setUp({
      map: TOWN,
      work: () => Promise.reject(new Error("no desk")),
    });
    await expect(run.go()).rejects.toThrow("no desk");
    expect(run.logs).toContain("error: no desk");
    expect(run.logs.at(-1)).toContain("the Run ends with the character on");
  });

  test("by a stop sends no more", async () => {
    let sent = -1;
    let cleared = -1;
    const run = setUp({
      work: async () => {
        sent = run.input().length;
        cleared = run.cleared();
        throw new OperationCancelledError();
      },
    });
    await expect(run.go()).rejects.toBeInstanceOf(OperationCancelledError);
    expect(run.input()).toHaveLength(sent);
    expect(run.cleared()).toBe(cleared);
    expect(run.logs.at(-1)).toContain("stopped with the character on");
  });
});
