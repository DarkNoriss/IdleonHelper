// The `play` mode from the character's map to the last daily try and back, on
// a game that plays by the rules module (#569).

import { describe, expect, test } from "bun:test";
import type { GameKit } from "@/shared/minehead/game";
import type { PlayedGame } from "@/shared/minehead/played-game";
import {
  accountWith,
  LIVE,
  LIVE_BASE_DAMAGE,
} from "@/shared/minehead/testing/kits";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import type { MineheadState } from "@/types/scripts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { createLeftCharacter } from "../../_shared/away/left-character";
import { refuseInGame } from "../../_shared/unfinished-game";
import { closeScreen } from "./game-end";
import type { MineheadSavedNow } from "./minehead-account";
import { createMineheadMemory, NOTHING_KEPT } from "./minehead-memory";
import { isScreenOpen } from "./opponent-tab";
import { playAll, type PlayDeps } from "./play";
import { createPlaySim, TOWN } from "./testing/play-sim";

const GRID = { columns: 7, rows: 4 };
/** Frostbite Towndra's first map, for one: any that has a point. */
const AWAY = 201;
/** Beaten in a Turn or two, and never, by the Play rule of the tests. */
const EASY = 3;
const HARD = 25;

const setUp = (
  given: Partial<Parameters<typeof createPlaySim>[0]> = {},
  saved: Partial<MineheadSavedNow> = {}
) => {
  const sim = createPlaySim({
    kit: LIVE,
    grid: GRID,
    baseDamage: LIVE_BASE_DAMAGE,
    opponent: HARD,
    map: AWAY,
    ...given,
  });
  const { mine } = sim;
  const logs: string[] = [];
  const frames: string[] = [];
  const kept: PlayedGame[] = [];
  const states: MineheadState[] = [];
  const chances: { kit: GameKit; hp: number }[] = [];
  const memory = createMineheadMemory((state) => states.push(state), {
    read: () => NOTHING_KEPT,
    write: () => {},
  });
  const deps: PlayDeps = {
    game: sim.game,
    token: mine.token,
    wait: sim.wait,
    now: mine.now,
    log: (level, msg) => logs.push(`${level}: ${msg}`),
    memory,
    save: sim.save,
    account: () => ({
      opponent: given.opponent ?? HARD,
      setup: () => ({ grid: GRID, kit: LIVE }),
      baseDamage: LIVE_BASE_DAMAGE,
      assumed: { combo: false, square166: false, cuts: false },
      open: true,
      isAllBeaten: false,
      triesLeft: 3,
      upgrades: accountWith({ numbas: 7 }),
      saveClock: 100,
      reset: 500_000,
      ...saved,
    }),
    planning: () => ({
      chance: async (kit, hp) => {
        chances.push({ kit, hp });
        return {
          chance: 0.25,
          rule: RULE,
          hpTaken: { mean: 0.5, spread: 0.1 },
          games: 1,
        };
      },
      forGame: () => ({ playRule: async () => RULE }),
    }),
    savedOf: () => ({ character: 2, whereabouts: sim.whereabouts() }),
    beforeMode: async () => ({}),
    left: createLeftCharacter(),
    clearScreen: async () => {
      await refuseInGame(deps, () => {});
      if (await isScreenOpen(sim.game)) {
        await closeScreen(deps);
      }
      return sim.clearMap();
    },
    keep: (played) => kept.push(played),
    keepFrame: async (why) => void frames.push(why),
    sawTries: (left) =>
      memory.sawTries({ left, seenAt: mine.now(), saveClock: 100 }),
  };
  return {
    sim,
    mine,
    logs,
    frames,
    kept,
    states,
    memory,
    deps,
    chances,
    play: () => playAll(deps),
    clicksOn: (what: string) =>
      mine.sent.filter((click) => click.what === what).length,
    isHome: () => ({
      map: sim.world.state.map,
      auto: sim.world.state.auto,
      shown: mine.shown(),
    }),
  };
};

const RULE = {
  attackAfter: 2,
  spendBlock: false,
  goldenFirst: false,
  button: "never",
} as const;
const HOME = { map: AWAY, auto: "on", shown: "town" } as const;

describe("play", () => {
  test("a stop leaves the character, and the next press brings it back", async () => {
    const run = setUp();
    const { sawTries } = run.deps;
    run.deps.sawTries = (left) => {
      sawTries(left);
      run.deps.sawTries = sawTries;
      throw new OperationCancelledError();
    };
    await expect(run.play()).rejects.toThrow(OperationCancelledError);
    expect(run.isHome()).toMatchObject({ map: TOWN, auto: "off" });
    run.memory.sawTries({ left: 0, seenAt: 0, saveClock: null });
    await run.play();
    expect(run.mine.starts).toEqual([]);
    expect(run.logs.join("\n")).toContain("no try left today");
    expect(run.isHome()).toEqual(HOME);
  });

  test("plays all daily tries and brings the character back with AUTO as it was", async () => {
    for (const auto of ["on", "off"] as const) {
      const run = setUp({ auto });
      await run.play();
      expect(run.mine.starts).toEqual([HARD, HARD, HARD]);
      expect(run.mine.tries()).toBe(0);
      expect(run.isHome()).toEqual({ ...HOME, auto });
      expect(run.kept).toHaveLength(3);
      for (const played of run.kept) {
        expect(played).toMatchObject({
          result: "lost",
          confirmed: true,
          takenOver: false,
          chance: 0.25,
          opponent: HARD,
        });
        expect(played.baseDamage).toBeCloseTo(LIVE_BASE_DAMAGE, -1);
      }
      expect(run.logs.join("\n")).toContain(
        "3 Minehead games played, 0 won and 3 lost: no try left today"
      );
      expect(run.logs.filter((line) => !line.startsWith("info"))).toEqual([]);
      expect(run.clicksOn("Doubler switch")).toBe(0);
      expect(run.clicksOn("START")).toBe(3);
      expect(run.memory.game()).toBeNull();
      expect(run.states.at(-1)?.unfinished).toBeNull();
    }
  });

  test("goes on to the next Opponent after a win, by the tab", async () => {
    // The 4th falls, and so on until one stands
    const run = setUp({ opponent: EASY });
    await run.play();
    const { starts } = run.mine;
    expect(starts.slice(0, 2)).toEqual([EASY, EASY + 1]);
    expect(run.kept[0]).toMatchObject({ result: "won", confirmed: true });
    expect(run.mine.tries()).toBe(0);
    expect(run.kept).toHaveLength(starts.length);
    expect(run.isHome()).toEqual(HOME);
  });

  test("ends once all 32 Opponents are beaten", async () => {
    const run = setUp({ opponent: 31, baseDamage: 1e30 });
    await run.play();
    expect(run.mine.starts).toEqual([31]);
    expect(run.kept[0]).toMatchObject({ result: "won", confirmed: true });
    expect(run.logs.join("\n")).toContain("all 32 Opponents are beaten");
    expect(run.isHome()).toEqual(HOME);
  });

  test("starts no new game after about ten minutes", async () => {
    const run = setUp({ opponent: EASY, baseDamage: 1e30 });
    const { game } = run.deps;
    run.deps.game = {
      ...game,
      click: async (point, given) => {
        await run.sim.wait(run.mine.shown() === "game" ? 40_000 : 0);
        await game.click(point, given);
      },
    };
    await run.play();
    expect(run.logs.join("\n")).toContain(
      "no new game is started after 10 minutes"
    );
    expect(run.mine.tries()).toBe(3);
    expect(run.mine.starts.length).toBeGreaterThan(3);
    expect(run.isHome()).toEqual(HOME);
  });

  test("goes nowhere without a try, with all beaten, or with Minehead closed", async () => {
    for (const [saved, why] of [
      [{ triesLeft: 0 }, "no try left today"],
      [{ isAllBeaten: true }, "all 32 Opponents are beaten"],
      [{ open: false }, "Minehead is not open yet"],
    ] as const) {
      const run = setUp({}, saved);
      await run.play();
      expect(run.logs.at(-1)).toBe(`info: no game is played: ${why}`);
      expect(run.sim.world.input()).toEqual([]);
      expect(run.mine.sent).toEqual([]);
    }
  });

  test("a second press ends with 'no try left' though the Save is older", async () => {
    const run = setUp({ tries: 1 });
    await run.play();
    const clicks = run.mine.sent.length;
    await run.play();
    expect(run.logs.at(-1)).toBe("info: no game is played: no try left today");
    expect(run.mine.sent).toHaveLength(clicks);
  });

  test("with a try by the Save and none on the tab it ends without START", async () => {
    const run = setUp({ tries: 0 });
    await run.play();
    expect(run.clicksOn("START")).toBe(0);
    expect(run.states.at(-1)?.triesSeen?.left).toBe(0);
    expect(run.isHome()).toEqual(HOME);
  });

  test("finishes a game that stands first", async () => {
    const run = setUp({ map: TOWN, tries: 1 });
    run.mine.showGame();
    await run.play();
    expect(run.kept.map(({ takenOver }) => takenOver)).toEqual([true, false]);
    expect(run.isHome()).toEqual({ ...HOME, map: TOWN });
  });
});

describe("before START", () => {
  test("a number that does not read is read again with the screen opened anew", async () => {
    for (const line of [
      "hp",
      "charges",
      "tries",
      "lives",
      "base damage",
    ] as const) {
      const run = setUp({
        tries: 1,
        blind: (asked, opened) => asked === line && opened === 1,
      });
      await run.play();
      expect([line, run.mine.starts.length]).toEqual([line, 1]);
      expect(run.logs.join("\n")).toContain("The screen is opened once more");
    }
  });

  test("still not read, it ends without a game, with the reason and a Kept Frame", async () => {
    for (const [line, name] of [
      ["hp", "HP"],
      ["charges", "Depth Charges"],
      ["tries", "tries left"],
      ["lives", "lives"],
      ["base damage", "base damage"],
    ] as const) {
      const run = setUp({ blind: (asked) => asked === line });
      await expect(run.play()).rejects.toThrow(name);
      expect(run.clicksOn("START")).toBe(0);
      expect(run.frames).toEqual(["tabs-unread"]);
      expect(run.memory.unread()).toMatchObject({
        runs: { [name]: 1 },
        reset: 500_000,
      });
      expect(run.isHome()).toEqual(HOME);
    }
  });

  test("the Runs in a row without a number are counted, until one reads all", async () => {
    let isBlind = true;
    const run = setUp({ blind: (asked) => isBlind && asked === "hp" });
    for (const runs of [1, 2, 3]) {
      await expect(run.play()).rejects.toThrow("HP");
      expect(run.memory.unread()?.runs.HP).toBe(runs);
    }
    isBlind = false;
    await run.play();
    expect(run.memory.unread()).toBeNull();
  });

  test("Mine Currency per hour is not needed", async () => {
    const run = setUp({ tries: 1, blind: (line) => line === "currency" });
    await run.play();
    expect(run.mine.starts).toHaveLength(1);
    expect(run.memory.measured()?.currencyPerHour).toBeNull();
  });

  test("lives other than the Save's wait once for a newer Save, then those of the screen count", async () => {
    for (const comes of [true, false]) {
      const run = setUp({ tries: 2 });
      let isNew = false;
      let waits = 0;
      const { account, save } = run.deps;
      run.deps.account = () => ({
        ...(account() as MineheadSavedNow),
        setup: () => ({
          grid: GRID,
          kit: isNew ? LIVE : { ...LIVE, lives: LIVE.lives - 1 },
        }),
      });
      run.deps.save = {
        ...save,
        waitForNewer: async () => {
          waits++;
          isNew = comes;
          return comes ? save.latest() : null;
        },
      };
      await run.play();
      expect(run.mine.starts).toHaveLength(2);
      expect(waits).toBe(1);
      expect(run.chances.map(({ kit }) => kit.lives)).toEqual([
        LIVE.lives,
        LIVE.lives,
      ]);
      expect(
        run.logs.filter((line) => line.includes("those of the screen count"))
      ).toHaveLength(comes ? 0 : 2);
    }
  });

  test("without the planning worker no try is spent", async () => {
    const run = setUp();
    run.deps.planning = () => ({
      chance: async () => {
        throw new WorkerUnavailableError("no worker");
      },
      forGame: () => ({ playRule: async () => RULE }),
    });
    await expect(run.play()).rejects.toThrow("no worker");
    expect(run.clicksOn("START")).toBe(0);
    expect(run.isHome()).toEqual(HOME);
  });

  test("a START that is lost is clicked again, one that is late is not", async () => {
    let lost = 0;
    const again = setUp({
      tries: 1,
      fault: (_, what) =>
        what === "START" && lost++ === 0 ? "lost" : undefined,
    });
    await again.play();
    expect(again.clicksOn("START")).toBe(2);
    expect(again.mine.starts).toHaveLength(1);

    const late = setUp({
      tries: 1,
      fault: (_, what) => (what === "START" ? 2000 : undefined),
    });
    await late.play();
    expect(late.clicksOn("START")).toBe(1);
    expect(late.kept[0]).toMatchObject({ confirmed: true });
  });

  test("a START that never lands ends it with a Kept Frame and no try spent", async () => {
    const run = setUp({
      fault: (_, what) => (what === "START" ? "lost" : undefined),
    });
    await expect(run.play()).rejects.toThrow("no Minehead game came");
    expect(run.clicksOn("START")).toBe(3);
    expect(run.frames).toEqual(["no-start"]);
    expect(run.mine.tries()).toBe(3);
    expect(run.isHome()).toEqual(HOME);
  });

  test("a game is the app's from the click on START, also when the Run stops then", async () => {
    const run = setUp({
      fault: (_, what) => (what === "START" ? 2000 : undefined),
    });
    const { wait } = run.deps;
    run.deps.wait = async (ms) => {
      await wait(ms);
      if (run.clicksOn("START") > 0) {
        throw new OperationCancelledError();
      }
    };
    await expect(run.play()).rejects.toThrow();
    run.memory.saw(true, 1);
    expect(run.memory.stillStands(2)?.byApp).toBe(true);
  });

  test("lost clicks on the way in and out are sent again", async () => {
    let n = 0;
    const run = setUp({
      tries: 1,
      fault: (_, what) =>
        (what === "town" || what === "close") && n++ % 2 === 0
          ? "lost"
          : undefined,
    });
    await run.play();
    expect(run.kept[0]).toMatchObject({ confirmed: true });
    expect(run.isHome()).toEqual(HOME);
  });
});

describe("what it learns", () => {
  test("the numbers of the tabs are kept with the levels of the Save", async () => {
    const run = setUp({ tries: 1 });
    await run.play();
    expect(run.memory.measured()).toMatchObject({
      character: 2,
      baseDamage: Math.floor(LIVE_BASE_DAMAGE),
      currencyPerHour: 11_541,
      account: accountWith({ numbas: 7 }),
    });
    expect(run.memory.measured()?.serverHp).toBeCloseTo(1.01, 4);
    expect(run.chances[0]!.hp).toBeGreaterThan(1);
  });

  test("the tries are told at START and after each game", async () => {
    const run = setUp({ tries: 2 });
    await run.play();
    const told = run.states.flatMap(({ triesSeen }) => triesSeen?.left ?? []);
    expect([...new Set(told)]).toEqual([2, 1, 0]);
    expect(
      run.states.find(({ unfinished }) => unfinished !== null)
    ).toMatchObject({ triesSeen: { left: 2 } });
  });

  test("more Depth Charges than the tab says count in the next game too", async () => {
    // The Save and the tab say one, and the first Turn holds many: the Block
    // stops the first of them, and the second is one too many.
    const run = setUp({
      kit: { ...LIVE, depthCharges: 1 },
      tries: 2,
      saves: false,
    });
    const laid = new Set<number>();
    run.mine.watch(() => {
      const game = run.mine.starts.length;
      if (game === 1 && !laid.has(game)) {
        laid.add(game);
        run.mine.lay(Array.from({ length: 28 }, (_, i) => (i < 24 ? 0 : 5)));
      }
    });
    await run.play();
    expect(run.kept[0]!.kit.depthCharges).toBeGreaterThan(1);
    expect(run.logs.join("\n")).toContain("more Depth Charges than expected");
    expect(run.chances.map(({ kit }) => kit.depthCharges)).toEqual([
      1,
      run.kept[0]!.kit.depthCharges,
    ]);
  });
});

describe("the way there and back", () => {
  test("a character that cannot travel is played only in town", async () => {
    for (const cannot of [{ carriesTeleportBane: true }, { isInForm: true }]) {
      const away = setUp({ whereabouts: cannot });
      await away.play();
      expect(away.mine.starts).toEqual([]);
      expect(away.logs.at(-1)).toStartWith("warn: no game is played: ");
      expect(away.isHome()).toEqual(HOME);

      const town = setUp({ whereabouts: cannot, map: TOWN, tries: 1 });
      await town.play();
      expect(town.mine.starts).toHaveLength(1);
      expect(town.sim.world.state.teleportedTo).toEqual([]);
      expect(town.isHome()).toEqual({ ...HOME, map: TOWN });
    }
  });

  test("a stop in a game leaves everything as it is", async () => {
    const run = setUp();
    run.mine.watch(() => {
      if (run.mine.attacks.length === 1) {
        run.mine.token.cancel();
      }
    });
    await expect(run.play()).rejects.toThrow(OperationCancelledError);
    expect(run.mine.shown()).toBe("game");
    expect(run.sim.world.state).toMatchObject({ map: TOWN, auto: "off" });
    expect(run.kept).toHaveLength(1);
    expect(run.states.at(-1)?.unfinished).not.toBeNull();
  });

  test("a game that takes no input stands, and the character stays in town", async () => {
    const run = setUp({
      fault: (_, what) => (what.startsWith("tile") ? "lost" : undefined),
    });
    await expect(run.play()).rejects.toThrow();
    expect(run.mine.shown()).toBe("game");
    expect(run.sim.world.state.map).toBe(TOWN);
    expect(run.logs.join("\n")).toContain("stands unfinished");
  });

  test("a character brought home after a Game restart goes back there, though the Save has it in town", async () => {
    const run = setUp({ tries: 1 });
    run.deps.beforeMode = async () => ({ broughtTo: AWAY });
    run.deps.savedOf = () => ({
      character: 2,
      whereabouts: { ...run.sim.whereabouts(), currentMap: TOWN },
    });
    await run.play();
    expect(run.mine.starts).toHaveLength(1);
    expect(run.isHome()).toEqual(HOME);
  });

  test("nothing is done without the Save that a Game restart asks for", async () => {
    const run = setUp();
    run.deps.beforeMode = async () => null;
    await run.play();
    expect(run.mine.sent).toEqual([]);
    expect(run.sim.world.input()).toEqual([]);
  });
});
