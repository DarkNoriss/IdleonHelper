// The way off the character's map and back (#749): a trip does not start from
// a screen that could not be cleared. The world map and AUTO are the Research
// sim's.

import { describe, expect, test } from "bun:test";
import { townOf } from "../../../../shared/research/world-map";
import type { RawJson } from "../../../../types/raw-json";
import {
  createSim,
  seeWayHome,
  type SimOptions,
} from "../../world7/research/testing/game-sim";
import { goAway, type Journey, type Stranded } from "./go-away";

const HOME = 305;
const TOWN = townOf(7);
const CHARACTER = 2;

const setUp = (
  given: Partial<SimOptions> & {
    stranded?: Stranded;
    /** Whether the game menu closes, by how often it was asked, from 1. */
    closes?: (nth: number, map: number) => boolean;
  } = {}
) => {
  const { stranded = null, closes = () => true, ...options } = given;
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
  const way = seeWayHome(deps);
  const records: (Stranded | null)[] = [];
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
  };
  let worked = 0;
  return {
    ...sim,
    way,
    records,
    cleared: () => cleared,
    worked: () => worked,
    go: () =>
      goAway(deps, journey, async ({ goToTown }) => {
        await goToTown();
        worked++;
      }),
  };
};

describe("a game menu that does not close", () => {
  const STAYS = "the game menu is still open";

  test("before the trip: no TELEPORT, no click on AUTO, no record", async () => {
    const run = setUp({ closes: () => false });
    await expect(run.go()).rejects.toThrow(STAYS);
    expect(run.cleared()).toBe(1);
    expect(run.input()).toEqual([]);
    expect(run.state).toMatchObject({ map: HOME, auto: "on" });
    expect(run.worked()).toBe(0);
    expect(run.records).toEqual([]);
    expect(run.way.left).toEqual([]);
  });

  test("the record of an earlier Run stays for the next one", async () => {
    const run = setUp({
      map: TOWN,
      auto: "off",
      stranded: { character: CHARACTER, on: [TOWN], home: HOME, auto: "on" },
      closes: () => false,
    });
    await expect(run.go()).rejects.toThrow(STAYS);
    expect(run.input()).toEqual([]);
    expect(run.records).toEqual([]);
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
