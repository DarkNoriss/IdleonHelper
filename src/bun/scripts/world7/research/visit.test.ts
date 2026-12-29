// The way to the Research desk by the map helper (#815, ADR 0113): what each of
// its answers means for a Run that works on the Research screen.

import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { parseResearch } from "../../../../parsers/research";
import { parseWhereabouts } from "../../../../parsers/whereabouts";
import { savedAccountOf } from "../../../../shared/research/saved-account";
import { townOf } from "../../../../shared/world-map/maps";
import type { RawJson } from "../../../../types/raw-json";
import type { Whereabouts } from "../../../../types/whereabouts";
import { WorldMapOpen } from "../../game-nav/world-map";
import { createLensSim, type LensSimOptions } from "./testing/lens-sim";
import { visitResearch } from "./visit";

const TOWN = townOf(7);
const START = 311;
const RESEARCH = parseResearch(sampleSave)!;

const setUp = (
  options: Partial<LensSimOptions> = {},
  whereabouts: Partial<Whereabouts> = {}
) => {
  const sim = createLensSim({
    account: savedAccountOf(RESEARCH)!.account,
    lenses: RESEARCH.lenses,
    multiplier: 1,
    save: () => sampleSave as unknown as RawJson,
    map: START,
    ...options,
  });
  const { game } = sim.deps;
  const { readText, clickWhenSeen } = game;
  let looks = 0;
  let atWork = -1;
  game.clickWhenSeen = async (...args) => {
    looks++;
    return clickWhenSeen(...args);
  };
  return {
    ...sim,
    /** How often the world map was opened. */
    looks: () => looks,
    /** The same when the work began; -1 when it did not. */
    looksAtWork: () => atWork,
    /** The world map does not read while `when` holds. */
    unreadWhen: (when: () => boolean) => {
      game.readText = async (request, o) =>
        request.region.y === 49 && when()
          ? { text: "", places: [], frame: "one" }
          : readText(request, o);
    },
    walks: () => sim.calls().filter(({ op }) => op === "key").length,
    go: (
      work: (reopen: () => Promise<void>) => Promise<void> = async () => {}
    ) =>
      visitResearch(
        sim.deps,
        {
          whereabouts: {
            ...parseWhereabouts(sampleSave as unknown as RawJson)!,
            currentMap: sim.character.map,
            ...whereabouts,
          },
        },
        async (reopen) => {
          atWork = looks;
          await work(reopen);
        }
      ),
  };
};

describe("the Run goes on", () => {
  test("in the town already: no TELEPORT", async () => {
    const run = setUp({ map: TOWN });
    await run.go();
    expect(run.looksAtWork()).toBe(1);
    expect(run.character).toMatchObject({ teleportedTo: [], auto: "off" });
    expect(run.logs.join("\n")).toContain("it stood there already");
  });

  test("once the world map names the town after the TELEPORT", async () => {
    const run = setUp();
    await run.go();
    expect(run.looksAtWork()).toBe(2);
    expect(run.character).toMatchObject({ teleportedTo: [TOWN], auto: "off" });
    expect(run.logs.join("\n")).toContain("the world map names it");
  });

  test("in the town with a character that must not teleport", async () => {
    const run = setUp({ map: TOWN }, { carriesTeleportBane: true });
    await run.go();
    expect(run.looksAtWork()).toBeGreaterThan(0);
    expect(run.character).toMatchObject({ teleportedTo: [], auto: "off" });
  });

  test("after a TELEPORT that was only slow", async () => {
    const run = setUp({ slowTeleportTo: TOWN });
    await run.go();
    expect(run.looksAtWork()).toBeGreaterThan(0);
    expect(run.character).toMatchObject({ teleportedTo: [TOWN], auto: "off" });
  });

  test("on a world map that does not read: the desk is the proof", async () => {
    const run = setUp({ map: TOWN });
    run.unreadWhen(() => true);
    await run.go();
    expect(run.looksAtWork()).toBeGreaterThan(0);
    expect(run.character).toMatchObject({ teleportedTo: [], auto: "off" });
    expect(run.logs.join("\n")).toContain("warn: go to Shimmerfin Grove");
  });

  test("on one that does not read after the TELEPORT, with no second one", async () => {
    const run = setUp();
    run.unreadWhen(() => run.character.map === TOWN);
    await run.go();
    expect(run.looksAtWork()).toBe(2);
    expect(run.character).toMatchObject({ teleportedTo: [TOWN], auto: "off" });
  });
});

test("the Research screen opened anew needs no other look at the world map", async () => {
  const run = setUp();
  await run.go(async (reopen) => {
    await reopen();
    await reopen();
  });
  expect(run.looks()).toBe(run.looksAtWork());
});

describe("the Run ends as failed, with no walk and AUTO left alone", () => {
  const failsWith = async (run: ReturnType<typeof setUp>, why: string) => {
    await expect(run.go()).rejects.toThrow(why);
    expect(run.looksAtWork()).toBe(-1);
    expect(run.walks()).toBe(0);
    expect(run.character.auto).toBe("on");
  };

  test("when TELEPORT did nothing", async () => {
    const run = setUp({ teleports: 0 });
    await failsWith(run, "TELEPORT did nothing");
    expect(run.character.map).toBe(START);
  });

  test("when the character must not teleport and is not there", async () => {
    const run = setUp({}, { carriesTeleportBane: true });
    await failsWith(run, "kills it when it teleports");
    expect(run.character.teleportedTo).toEqual([]);
  });

  test("when it must not teleport and the world map does not read, also in the town", async () => {
    const run = setUp({ map: TOWN }, { carriesTeleportBane: true });
    run.unreadWhen(() => true);
    await failsWith(run, "kills it when it teleports");
  });

  test("when the world map stays open after the TELEPORT: nothing more is sent", async () => {
    const run = setUp();
    const { clearScreen } = run.deps;
    let sent = -1;
    run.deps.clearScreen = async () => {
      if (run.character.map === TOWN) {
        sent = sent < 0 ? run.calls().length : sent;
        throw new WorldMapOpen();
      }
      return clearScreen();
    };
    await expect(run.go()).rejects.toBeInstanceOf(WorldMapOpen);
    expect(run.calls()).toHaveLength(sent);
    expect(run.looksAtWork()).toBe(-1);
    expect(run.character).toMatchObject({ teleportedTo: [TOWN], auto: "on" });
  });

  test("when the town cannot be selected", async () => {
    await failsWith(setUp({ closed: [TOWN] }), "cannot be selected");
  });

  test("when the world map has it elsewhere after the TELEPORT", async () => {
    const run = setUp();
    const { game } = run.deps;
    const { clickWhenSeen } = game;
    game.clickWhenSeen = async (...args) => {
      if (run.character.teleportedTo.length > 0) {
        run.character.map = START;
      }
      return clickWhenSeen(...args);
    };
    await failsWith(run, "the world map has the character elsewhere");
    expect(run.character.teleportedTo).toEqual([TOWN]);
    expect(run.logs.at(-1)).toContain("a map that is not known");
  });
});
