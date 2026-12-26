// Minehead Auto from its look at the Save to the character back on its map
// (#572), on a game that plays by the rules module, with a shop.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BuyPlan, BuyPlanInput } from "@/shared/minehead/buy-plan";
import type { MineheadCycleSummary } from "@/shared/minehead/cycle-summary";
import { ALL_JOBS, type MineheadSwitches } from "@/shared/minehead/due";
import { gameKit } from "@/shared/minehead/game";
import {
  depthCharges,
  gridSize,
  upgradeCost,
  withLevels,
} from "@/shared/minehead/rules";
import {
  SAMPLE_BASE_DAMAGE,
  SAMPLE_CUTS,
  SAMPLE,
} from "@/shared/minehead/testing/sample-account";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import type { MineheadSave } from "@/types/minehead";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { createAfterRestart } from "../../_shared/away/after-restart";
import {
  createKeptStranded,
  HONOURED_MS,
} from "../../_shared/away/kept-stranded";
import { createLeftCharacter } from "../../_shared/away/left-character";
import type { BackFromBefore } from "../../_shared/away/way-home";
import { FrozenFrames } from "../../_shared/back-off";
import { refuseInGame } from "../../_shared/unfinished-game";
import type { WorkEnd } from "../../define-script";
import { type MineheadAutoDeps, runMineheadAuto } from "./auto";
import { createMineheadAutoMemory } from "./auto-memory";
import { closeScreen } from "./game-end";
import { createMineheadMemory, NOTHING_KEPT } from "./minehead-memory";
import { isScreenOpen } from "./opponent-tab";
import { createPlaySim, TOWN } from "./testing/play-sim";
import type { RowsOptions } from "./testing/upgrade-rows";

const AWAY = 201;
/** One that falls in a Turn or two, and one that never does. */
const EASY = 3;
const HARD = 25;
const MINUTE_MS = 60_000;
const CURRENCY = 6_250_000;

const ACCOUNT: MineheadSave = {
  ...(SAMPLE.account as MineheadSave),
  open: true,
  depthChargeCuts: SAMPLE_CUTS,
  square146: 0,
  square166: 0,
  mineCurrency: CURRENCY,
};
const failed = (why: string, mayTryAgain = true): WorkEnd => ({
  kind: "failed",
  why: expect.stringContaining(why),
  mayTryAgain,
});
/** Levels of Miney Farmey I that together raise the rate by 5%. */
const FARMEYS = [5, 5, 5, 5, 5];
const GRID = gridSize(ACCOUNT)!;
const RULE = {
  attackAfter: 2,
  spendBlock: false,
  goldenFirst: false,
  button: "never",
} as const;

/** A plan for the next levels of these upgrades, from the account asked for. */
const planOf = (input: BuyPlanInput, upgrades: readonly number[]): BuyPlan => {
  let { account } = input;
  const buys = upgrades.map((upgrade) => {
    const cost = upgradeCost(upgrade, account, 50)!;
    account = withLevels(account, upgrade, 1);
    return { upgrade, level: account.upgradeLevels[upgrade]!, cost };
  });
  return {
    buys: buys as BuyPlan["buys"],
    savingFor: null,
    strength: { before: 1, after: 1 },
    left: 0,
  };
};

type Given = Partial<
  Omit<Parameters<typeof createPlaySim>[0], "rows" | "kit" | "grid">
> & {
  shop?: Partial<Omit<RowsOptions, "account">>;
  /** What each plan names, by its number from 0. */
  plans?: (nth: number, input: BuyPlanInput) => readonly number[];
  saved?: Partial<MineheadSave>;
  switches?: Partial<MineheadSwitches>;
};

const setUp = ({
  shop,
  plans = (_nth, { mineCurrency }) => (mineCurrency === CURRENCY ? [0, 0] : []),
  saved = {},
  switches = {},
  ...given
}: Given = {}) => {
  const opponent = given.opponent ?? HARD;
  const kit = gameKit(ACCOUNT, {
    depthCharges: depthCharges(opponent, SAMPLE_CUTS),
    square146: 0,
    square166: 0,
  })!;
  const sim = createPlaySim({
    baseDamage: SAMPLE_BASE_DAMAGE,
    map: AWAY,
    ...given,
    kit,
    grid: GRID,
    opponent,
    rows: { ...shop, account: ACCOUNT, currency: CURRENCY },
  });
  const { mine, world } = sim;
  const logs: string[] = [];
  const summaries: MineheadCycleSummary[] = [];
  const asked: BuyPlanInput[] = [];
  const memory = createMineheadMemory(() => {}, {
    read: () => NOTHING_KEPT,
    write: () => {},
  });
  const auto = createMineheadAutoMemory();
  const minehead = (): MineheadSave => ({
    ...ACCOUNT,
    opponentsBeaten: opponent,
    triesLeft: 3,
    gameClock: 1000,
    secondsToReset: 5 * 3600,
    ...saved,
    upgradeLevels: [...(memory.levelsAhead() ?? ACCOUNT.upgradeLevels)],
    mineCurrency: memory.currencyAhead() ?? CURRENCY,
  });
  const start = mine.now();
  const deps: MineheadAutoDeps = {
    game: sim.game,
    token: mine.token,
    wait: sim.wait,
    now: mine.now,
    log: (level, msg) => logs.push(`${level}: ${msg}`),
    memory,
    save: {
      ...sim.save,
      latest: () => ({
        ...sim.save.latest()!,
        receivedAt: start,
        lastUpdated: start,
      }),
    },
    account: () => ({
      opponent,
      setup: () => ({ grid: GRID, kit }),
      baseDamage: SAMPLE_BASE_DAMAGE,
      assumed: { combo: false, square166: false, cuts: false },
      open: true,
      isAllBeaten: false,
      triesLeft: 3,
      upgrades: minehead(),
      saveClock: 1000,
      reset: (1000 + 5 * 3600) * 1000,
    }),
    planning: () => ({
      buys: async (input) => {
        asked.push(input);
        return planOf(input, plans(asked.length - 1, input));
      },
      strength: async () => 1000,
      chance: async () => ({
        chance: 0.25,
        rule: RULE,
        hpTaken: { mean: 0.5, spread: 0.1 },
        games: 1,
      }),
      forGame: () => ({ playRule: async () => RULE }),
    }),
    savedOf: () => ({ character: 2, whereabouts: sim.whereabouts() }),
    savedForAuto: () => ({
      character: 2,
      whereabouts: sim.whereabouts(),
      minehead: minehead(),
      researchLevel: 60,
    }),
    beforeMode: async (): Promise<BackFromBefore | null> => ({}),
    keepWayHome: () => {},
    left: createLeftCharacter(),
    untouched: { keep: () => "there", drop: () => {} },
    clearScreen: async () => {
      await refuseInGame(deps, () => {});
      if (await isScreenOpen(sim.game)) {
        await closeScreen(deps);
      }
      return sim.clearMap();
    },
    keepFrame: async () => {},
    sawTries: (left) =>
      memory.sawTries({ left, seenAt: mine.now(), saveClock: 1000 }),
    auto,
    sessionId: "one",
    switches: { ...ALL_JOBS, ...switches },
    awayFor: () => null,
    isGameFrozen: () => false,
    keepCycle: (summary) => summaries.push(summary),
  };
  return {
    sim,
    mine,
    logs,
    log: () => logs.join("\n"),
    summaries,
    asked,
    memory,
    auto,
    deps,
    run: () => runMineheadAuto(deps),
    /** Minutes to the next Run from now. */
    comesBackIn: ({ nextRunAt }: { nextRunAt: number }) =>
      Math.round((nextRunAt - mine.now()) / MINUTE_MS),
    noInput: () => {
      expect(world.input()).toEqual([]);
      expect(mine.sent).toEqual([]);
    },
    isHome: (map = AWAY) => {
      expect({
        map: world.state.map,
        auto: world.state.auto,
        shown: mine.shown(),
      }).toEqual({ map, auto: "on", shown: "town" });
    },
  };
};

describe("a look at the Save", () => {
  test("nothing due: one line, no input, no Minehead Cycle, and the time of the next look", async () => {
    const run = setUp({ saved: { triesLeft: 0 } });
    const next = await run.run();
    run.noInput();
    expect(next.work).toEqual({
      kind: "nothingDue",
      why: expect.stringContaining("no daily try is left"),
    });
    expect(run.logs).toEqual([
      "info: Nothing is due now: no daily try is left before the daily reset",
    ]);
    expect(run.comesBackIn(next)).toBe(60);
    expect(run.summaries).toEqual([]);
    expect(run.asked).toEqual([]);
    expect(run.auto.state()).toMatchObject({
      running: null,
      nextLook: { at: next.nextRunAt, why: "look" },
      failure: null,
    });
  });

  test("comes back at the daily reset when that is sooner", async () => {
    const run = setUp({ saved: { triesLeft: 0, secondsToReset: 1200 } });
    const next = await run.run();
    expect(run.comesBackIn(next)).toBe(20);
    expect(run.auto.state()?.nextLook?.why).toBe("reset");
  });

  test("says why it stays, and looks hourly", async () => {
    for (const [given, why] of [
      [{ switches: { play: false, buy: false } }, "both switched off"],
      [{ saved: { open: false } }, "not open yet"],
      [{ saved: { opponentsBeaten: 32 } }, "all 32 Opponents are beaten"],
      [{ whereabouts: { carriesTeleportBane: true } }, "Nothing is due now"],
    ] as const) {
      const run = setUp(given);
      const next = await run.run();
      run.noInput();
      expect(run.log()).toContain(why);
      expect(next.work.kind).toBe("nothingDue");
      expect(run.comesBackIn(next)).toBe(60);
      expect(run.summaries).toEqual([]);
    }
  });

  test("waits for a Save, and for one of this start of the app", async () => {
    const none = setUp();
    none.deps.save = { ...none.deps.save, latest: () => null };
    const waits = await none.run();
    expect(none.comesBackIn(waits)).toBe(5);
    expect(waits.work).toEqual(failed("no Save yet"));
    none.noInput();
    const old = setUp();
    const { latest } = old.deps.save;
    old.deps.save = {
      ...old.deps.save,
      latest: () => ({ ...latest()!, fromCache: true }),
    };
    const waitsToo = await old.run();
    expect(old.comesBackIn(waitsToo)).toBe(1);
    expect(waitsToo.work).toEqual(failed("before the app started"));
    old.noInput();
  });
});

describe("a Minehead Cycle", () => {
  test("plans before it moves, buys, plays every try and comes home", async () => {
    const run = setUp();
    let movedAtPlan = null as number | null;
    const { planning } = run.deps;
    run.deps.planning = () => ({
      ...planning(),
      buys: (input) => {
        movedAtPlan ??= run.sim.world.input().length;
        return planning().buys(input);
      },
    });
    const next = await run.run();
    expect(movedAtPlan).toBe(0);
    expect(next.work).toEqual({ kind: "done" });
    expect(run.mine.rows!.bought).toEqual([0, 0]);
    expect(run.mine.starts).toEqual([HARD, HARD, HARD]);
    run.isHome();
    expect(run.logs.filter((line) => !line.startsWith("info"))).toEqual([]);
    expect(run.comesBackIn(next)).toBe(60);
    expect(run.auto.state()?.said).toContain(
      "2 levels bought, 3 games played, 0 won"
    );

    const [summary] = run.summaries;
    expect(run.summaries).toHaveLength(1);
    expect(summary).toMatchObject({
      ended: "done",
      why: null,
      before: {
        opponent: HARD,
        triesLeft: 3,
        mineCurrency: CURRENCY,
        currencyPerHour: 11_541,
        baseDamage: SAMPLE_BASE_DAMAGE,
        strength: 1000 * SAMPLE_BASE_DAMAGE,
        levels: ACCOUNT.upgradeLevels,
        researchLevel: 60,
      },
      after: { opponent: HARD, triesLeft: 0 },
    });
    const { after, bought, games, reset, end } = summary!;
    expect(reset! - end).toBeGreaterThan(0);
    expect(reset! - end).toBeLessThanOrEqual(24 * 60 * 60_000);
    expect(bought.map(({ upgrade }) => upgrade)).toEqual([0, 0]);
    expect(after.levels[0]).toBe(ACCOUNT.upgradeLevels[0]! + 2);
    expect(after.baseDamage!).toBeGreaterThan(SAMPLE_BASE_DAMAGE);
    expect(after.mineCurrency!).toBeLessThan(
      CURRENCY - bought[0]!.cost - bought[1]!.cost + 1
    );
    expect(games).toHaveLength(3);
    expect(games[0]).toMatchObject({
      chance: 0.25,
      expected: { mean: 0.5, spread: 0.1 },
      result: "lost",
    });
    expect(games[0]!.turns.length).toBeGreaterThan(0);
    expect(JSON.stringify(summary)).not.toContain("character");
  });

  test("the next Run finds nothing due and buys nothing twice", async () => {
    const run = setUp({ plans: () => [0] });
    await run.run();
    const inputs = run.mine.sent.length;
    const { bought } = run.mine.rows!;
    const before = bought.length;
    await run.run();
    expect(run.mine.sent).toHaveLength(inputs);
    expect(bought).toHaveLength(before);
    expect(run.summaries).toHaveLength(1);
  });

  test("plans again after a win, for the next Opponent, and buys by it", async () => {
    const run = setUp({
      opponent: EASY,
      tries: 1,
      plans: (nth) => (nth < 3 ? [0] : []),
    });
    await run.run();
    expect(run.mine.starts.slice(0, 2)).toEqual([EASY, EASY + 1]);
    const planned = run.asked.length;
    expect(planned).toBeGreaterThan(2);
    // The 2nd plan is by the screen's rate, which the 1st could not know
    expect(run.asked[0]!.currencyPerHour).toBeNull();
    expect(run.asked[1]!.currencyPerHour).toBe(11_541);
    expect(run.mine.rows!.bought.length).toBeGreaterThan(1);
    expect(run.asked[2]!.mineCurrency!).toBeLessThan(CURRENCY);
    expect(run.summaries[0]!.after.opponent).toBeGreaterThan(EASY);
    run.isHome();
  });

  test("plans once by the screen when it shows what the plan was made for", async () => {
    const run = setUp();
    run.memory.measure({
      seenAt: 0,
      character: 2,
      baseDamage: SAMPLE_BASE_DAMAGE,
      currencyPerHour: 11_541,
      serverHp: null,
      serverCost: null,
      account: ACCOUNT,
    });
    await run.run();
    expect(run.asked).toHaveLength(1);
  });

  test("plans by the Depth Charges on the screen when the Save says others", async () => {
    const run = setUp({ chargesOnTab: 5 });
    await run.run();
    expect(run.asked[0]!.outside.depthCharges).not.toBe(5);
    expect(run.asked[1]!.outside.depthCharges).toBe(5);
  });

  test("a level already there is planned anew, and the games are played", async () => {
    // The screen is a level ahead of the Save: the plan's cost is not shown
    const run = setUp({ plans: () => [0] });
    run.mine.rows!.levels[0]!++;
    await run.run();
    expect(run.mine.starts).toHaveLength(3);
    run.isHome();
  });

  test("when buying fails it still plays, and says so", async () => {
    const run = setUp({ shop: { fault: () => "lost" } });
    const next = await run.run();
    expect(run.mine.rows!.bought).toEqual([]);
    expect(run.mine.starts).toHaveLength(3);
    run.isHome();
    expect(run.summaries[0]).toMatchObject({ ended: "failed", bought: [] });
    expect(run.summaries[0]!.why).toContain("buying: ");
    expect(next.work).toEqual(failed("buying: "));
    expect(run.comesBackIn(next)).toBe(5);
    expect(run.auto.state()?.failure).toContain("buying: ");
  });

  test("without a plan it plays all the same", async () => {
    const run = setUp({ saved: { sushiKinds: null } });
    await run.run();
    expect(run.asked).toEqual([]);
    expect(run.log()).toContain("cannot be planned");
    expect(run.mine.starts).toHaveLength(3);
  });

  test("without the worker it neither buys nor starts a game, and stays", async () => {
    for (const switches of [{}, { buy: false }]) {
      const run = setUp({ switches });
      const none = async (): Promise<never> => {
        throw new WorkerUnavailableError("no worker");
      };
      const { planning } = run.deps;
      run.deps.planning = () => ({
        ...planning(),
        buys: none,
        strength: none,
        chance: none,
      });
      const next = await run.run();
      run.noInput();
      expect(run.mine.rows!.bought).toEqual([]);
      expect(run.comesBackIn(next)).toBe(5);
      expect(run.auto.state()?.failure).toContain("no worker");
      expect(next.work).toEqual(failed("no worker"));
    }
  });

  test("starts no new game after ten minutes and is back in one", async () => {
    const run = setUp({ opponent: EASY, baseDamage: 1e30, plans: () => [] });
    const { game } = run.deps;
    run.deps.game = {
      ...game,
      click: async (point, given) => {
        await run.sim.wait(run.mine.shown() === "game" ? 40_000 : 0);
        await game.click(point, given);
      },
    };
    const next = await run.run();
    expect(run.comesBackIn(next)).toBe(1);
    expect(next.work).toEqual({
      kind: "moreToday",
      why: expect.stringContaining("tries left"),
    });
    expect(run.summaries[0]!.ended).toBe("timeUp");
    expect(run.auto.state()?.nextLook?.why).toBe("timeUp");
    run.isHome();
  });
});

describe("its switches", () => {
  test("with playing off it goes once a day only to buy", async () => {
    const run = setUp({ switches: { play: false } });
    expect((await run.run()).work).toEqual({ kind: "done" });
    expect(run.mine.starts).toEqual([]);
    expect(run.mine.rows!.bought).toEqual([0, 0]);
    run.isHome();
    expect(run.memory.state().boughtOn).toMatchObject({
      reset: (1000 + 5 * 3600) * 1000,
    });
    expect(run.summaries[0]!.before.baseDamage).toBe(SAMPLE_BASE_DAMAGE);
    const inputs = run.mine.sent.length;
    await run.run();
    expect(run.mine.sent).toHaveLength(inputs);
    expect(run.log()).toContain("today's buying is done");
  });

  test("with playing off and no try left it can still buy", async () => {
    const run = setUp({
      switches: { play: false },
      saved: { triesLeft: 0 },
      tries: 0,
    });
    await run.run();
    expect(run.mine.rows!.bought).toEqual([0, 0]);
    run.isHome();
  });

  test("with buying off it plays and buys nothing", async () => {
    const run = setUp({ switches: { buy: false } });
    await run.run();
    expect(run.asked).toEqual([]);
    expect(run.mine.buyClicks()).toBe(0);
    expect(run.mine.starts).toHaveLength(3);
  });

  test("with playing off the player's own game is left alone", async () => {
    const run = setUp({ map: TOWN, switches: { play: false } });
    run.mine.showGame();
    const next = await run.run();
    run.noInput();
    expect(run.log()).toContain("it is yours");
    expect(next.work.kind).toBe("nothingDue");
    expect(run.comesBackIn(next)).toBe(60);
    expect(run.memory.state().unfinished?.byApp).toBe(false);
    expect(run.summaries).toEqual([]);
  });
});

describe("what a Minehead Cycle keeps", () => {
  test('"before" is from ahead of a game that stood, with the numbers of the screen', async () => {
    const run = setUp({ map: TOWN, opponent: EASY, tries: 1 });
    run.mine.showGame();
    await run.run();
    const [{ before, after, games } = expect.unreachable()] = run.summaries;
    expect(games[0]).toMatchObject({ takenOver: true, result: "won" });
    expect(before).toMatchObject({
      opponent: EASY,
      triesLeft: 3,
      baseDamage: SAMPLE_BASE_DAMAGE,
      strength: 1000 * SAMPLE_BASE_DAMAGE,
    });
    expect(after.opponent!).toBeGreaterThan(EASY);
  });

  test("a game under a message from Lava is one too, also when it is stopped", async () => {
    const run = setUp({ map: TOWN, opponent: HARD });
    run.mine.showGame();
    run.mine.showLava();
    run.mine.watch(() => {
      if (run.mine.attacks.length > 0) {
        run.mine.token.cancel();
      }
    });
    await expect(run.run()).rejects.toThrow(OperationCancelledError);
    expect(run.summaries).toHaveLength(1);
    expect(run.summaries[0]).toMatchObject({
      ended: "stopped",
      before: { opponent: HARD },
      games: [{ takenOver: true, result: "stands" }],
    });
  });

  test("a frozen game that cuts it off is not the player's stop", async () => {
    const run = setUp();
    run.deps.isGameFrozen = () => true;
    run.deps.sawTries = () => {
      throw new OperationCancelledError();
    };
    await expect(run.run()).rejects.toThrow(OperationCancelledError);
    expect(run.summaries[0]).toMatchObject({
      ended: "frozen",
      why: "the game froze",
    });
  });

  test("the last try lost after ten minutes leaves nothing for a next Run", async () => {
    const run = setUp({ tries: 1, plans: () => [] });
    const { game } = run.deps;
    run.deps.game = {
      ...game,
      click: async (point, given) => {
        await run.sim.wait(run.mine.shown() === "game" ? 120_000 : 0);
        await game.click(point, given);
      },
    };
    const next = await run.run();
    expect(run.summaries[0]!.ended).toBe("done");
    expect(next.work).toEqual({ kind: "done" });
    expect(run.comesBackIn(next)).toBeGreaterThan(1);
  });

  test("why a game broke off, and that it stands", async () => {
    const run = setUp();
    const { planning } = run.deps;
    run.deps.planning = () => ({
      ...planning(),
      forGame: () => ({
        playRule: async () => {
          // One is asked for before START
          if (run.mine.starts.length > 0) {
            throw new Error("no rule came");
          }
          return RULE;
        },
      }),
    });
    const next = await run.run();
    expect(run.summaries[0]!.ended).toBe("stands");
    expect(next.work).toEqual(failed("no rule came"));
    expect(run.summaries[0]!.why).toContain("no rule came");
    expect(run.summaries[0]!.why).toContain("stands");
    expect(run.comesBackIn(next)).toBe(5);
  });
});

describe("a buy that shows something else", () => {
  test("is no failure when the new plan names nothing to buy", async () => {
    // The game's server changed the costs from the 11th upgrade on
    const run = setUp({
      shop: { serverCost: 1.5 },
      plans: (nth) => (nth < 2 ? [13] : []),
    });
    await run.run();
    expect(run.asked).toHaveLength(3);
    expect(run.mine.rows!.bought).toEqual([]);
    expect(run.summaries[0]).toMatchObject({ ended: "done", why: null });
  });

  test("a rate that is not as predicted is planned by anew", async () => {
    // The sim's rate stands still, whatever is bought
    const run = setUp({
      plans: (nth) => (nth < 2 ? FARMEYS : []),
    });
    await run.run();
    expect(run.mine.rows!.bought).toEqual(FARMEYS);
    expect(run.asked).toHaveLength(3);
    expect(run.log()).toContain("not as predicted");
  });
});

describe("a Run that does not come to its end", () => {
  test("a game that stands is played on first, then the rest", async () => {
    const run = setUp({ map: TOWN, tries: 1 });
    run.mine.showGame();
    await run.run();
    expect(run.summaries[0]!.games.map(({ takenOver }) => takenOver)).toEqual([
      true,
      false,
    ]);
    run.isHome(TOWN);
  });

  test("a stop leaves a Minehead Cycle, and the next Run brings the character back", async () => {
    const run = setUp();
    const { sawTries } = run.deps;
    run.deps.sawTries = (left) => {
      sawTries(left);
      run.deps.sawTries = sawTries;
      throw new OperationCancelledError();
    };
    await expect(run.run()).rejects.toThrow(OperationCancelledError);
    expect(run.summaries).toHaveLength(1);
    expect(run.summaries[0]).toMatchObject({ ended: "stopped", why: null });
    expect(run.auto.state()).toMatchObject({ running: null, nextLook: null });
    run.memory.sawTries({ left: 0, seenAt: run.mine.now(), saveClock: null });
    const { work } = await run.run();
    expect(work).toEqual({
      kind: "nothingDue",
      why: expect.stringContaining("no daily try is left"),
    });
    run.isHome();
    expect(run.logs.at(-1)).toContain("the character is back on its map");
    // Bringing it back alone is no Minehead Cycle
    expect(run.summaries).toHaveLength(1);
  });

  test("Frozen Frames end it as frozen, and it is back in a minute", async () => {
    const run = setUp();
    run.deps.sawTries = () => {
      throw new FrozenFrames("the Frames froze");
    };
    const next = await run.run();
    expect(run.summaries[0]!.ended).toBe("frozen");
    expect(next.work).toEqual(failed("the Frames froze"));
    expect(run.comesBackIn(next)).toBe(1);
    expect(run.auto.state()?.nextLook?.why).toBe("frozen");
  });

  test("a failed Run brings the character home and waits longer each time", async () => {
    const run = setUp({ blind: (line) => line === "hp" });
    for (const minutes of [5, 10]) {
      const next = await run.run();
      expect(run.comesBackIn(next)).toBe(minutes);
      expect(next.work).toMatchObject({ kind: "failed", mayTryAgain: true });
      run.isHome();
    }
    // The 3rd Run in a row without the number ends the day
    const next = await run.run();
    expect(run.auto.state()?.nextLook?.why).toBe("unread");
    expect(next.work).toMatchObject({ kind: "failed", mayTryAgain: false });
    expect(run.comesBackIn(next)).toBeGreaterThan(200);
    const inputs = run.mine.sent.length;
    expect((await run.run()).work).toEqual(failed("could not be read", false));
    expect(run.mine.sent).toHaveLength(inputs);
  });

  test("a character another Script has away is not moved", async () => {
    const run = setUp();
    run.deps.awayFor = () => "Research has the character";
    const next = await run.run();
    run.noInput();
    expect(run.comesBackIn(next)).toBe(5);
    expect(run.auto.state()?.failure).toBe("Research has the character");
    expect(next.work).toEqual({
      kind: "away",
      why: "Research has the character",
    });
  });

  test("after a Game restart it does nothing before a Save of that game", async () => {
    const run = setUp();
    let isKept = false;
    run.deps.beforeMode = async () => null;
    run.deps.keepWayHome = () => {
      isKept = true;
    };
    const next = await run.run();
    run.noInput();
    expect(isKept).toBe(true);
    expect(next.work).toEqual(failed("no Save came since the game is back"));
    expect(run.comesBackIn(next)).toBe(5);
    expect(run.summaries).toEqual([]);
  });
});

describe("how its work ended", () => {
  test("a Save that does not tell what is due is a failure", async () => {
    for (const [given, why] of [
      [{ saved: { triesLeft: null } }, "how many daily tries are left"],
      [{ saved: { open: null } }, "whether Minehead is open"],
      [
        { saved: { triesLeft: 0, secondsToReset: 0 } },
        "the daily reset has passed",
      ],
      [
        { switches: { play: false }, saved: { sushiKinds: null } },
        "there is no plan",
      ],
    ] as const) {
      const run = setUp(given);
      expect((await run.run()).work).toEqual(failed(why));
      run.noInput();
    }
  });

  test("a newer Save that leaves nothing to do is nothing due", async () => {
    const run = setUp();
    // It comes between the look and the way out.
    run.deps.awayFor = () => {
      run.memory.sawTries({ left: 0, seenAt: run.mine.now(), saveClock: null });
      return null;
    };
    expect((await run.run()).work).toEqual({
      kind: "nothingDue",
      why: expect.stringContaining("no daily try is left"),
    });
    expect(run.log()).toContain("the newer Save leaves nothing to do");
    expect(run.summaries).toEqual([]);
  });

  test("a finished game alone is done, but not when the tries are not known", async () => {
    for (const [triesLeft, work] of [
      [0, { kind: "done" }],
      [null, failed("how many daily tries are left")],
    ] as const) {
      const run = setUp({ map: TOWN, saved: { triesLeft }, tries: 0 });
      run.deps.sawTries = () => {};
      run.mine.showGame();
      expect((await run.run()).work).toEqual(work);
      expect(run.summaries[0]!.games).toHaveLength(1);
      expect(run.mine.starts).toEqual([]);
    }
  });

  test("out of time with tries left is more today, also when buying failed", async () => {
    const run = setUp({
      opponent: EASY,
      baseDamage: 1e30,
      shop: { fault: () => "lost" },
    });
    const { game } = run.deps;
    run.deps.game = {
      ...game,
      click: async (point, given) => {
        await run.sim.wait(run.mine.shown() === "game" ? 40_000 : 0);
        await game.click(point, given);
      },
    };
    const next = await run.run();
    expect(next.work).toEqual({
      kind: "moreToday",
      why: expect.stringContaining("buying: "),
    });
    expect(run.summaries[0]!.ended).toBe("failed");
    expect(run.comesBackIn(next)).toBe(5);
  });
});

describe("after the app died in the middle of a Minehead Cycle (#723)", () => {
  const ITEM = "item-1";
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "minehead-start-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const file = () => join(dir, "minehead", "left-character.json");
  const onDisk = () => JSON.parse(readFileSync(file(), "utf8")) as unknown;

  /** One start of the app on the data folder, with the game as it stands. */
  const startApp = (given: Given = {}, later = 0) => {
    const run = setUp(given);
    const kept: string[] = [];
    run.deps.left = createLeftCharacter(
      createKeptStranded({
        file,
        now: () => run.mine.now() + later,
        log: (level, msg) => kept.push(`${level}: ${msg}`),
      }),
      () => ITEM
    );
    return { ...run, kept };
  };

  /** Nothing of the process goes on once it stands in town. */
  const dieInTown = async () => {
    const run = startApp();
    const { click } = run.deps.game;
    const atTeleport: unknown[] = [];
    run.deps.game.click = async (...args) => {
      const { map } = run.sim.world.state;
      const record = existsSync(file()) ? onDisk() : null;
      await click(...args);
      if (run.sim.world.state.map !== map) {
        atTeleport.push(record);
      }
    };
    await new Promise<void>((died, failed) => {
      const { readText } = run.deps.game;
      run.deps.game.readText = (...args) => {
        if (
          run.sim.world.state.map === TOWN &&
          run.sim.world.state.auto === "off"
        ) {
          died();
          return new Promise<never>(() => {});
        }
        return readText(...args);
      };
      run.run().then(() => failed(new Error("the app did not die")), failed);
    });
    expect(run.sim.world.state).toMatchObject({ map: TOWN, auto: "off" });
    expect(atTeleport).toEqual([
      expect.objectContaining({
        itemId: ITEM,
        stranded: { character: 2, on: [AWAY, TOWN], home: AWAY, auto: "on" },
      }),
    ]);
  };
  const IN_TOWN = {
    map: TOWN,
    auto: "off",
    saved: { triesLeft: 0 },
  } satisfies Given;

  test("the next start brings the character home with AUTO on, also with nothing due", async () => {
    await dieInTown();
    const next = startApp(IN_TOWN);
    await next.run();
    next.isHome();
    expect(existsSync(file())).toBe(false);
  });

  test("a record older than 24 hours sends nothing, and the log has the map and AUTO", async () => {
    await dieInTown();
    const next = startApp(IN_TOWN, HONOURED_MS + MINUTE_MS);
    await next.run();
    next.noInput();
    expect(next.sim.world.state).toMatchObject({ map: TOWN, auto: "off" });
    expect(next.kept).toHaveLength(1);
    expect(next.kept[0]).toMatch(/its own map was .+, and AUTO was on/);
    expect(existsSync(file())).toBe(false);
  });

  describe("and over a Game restart (#739)", () => {
    /** A map that is not on the record. */
    const ELSEWHERE = 305;

    /** A Run that was stopped in town, and the game started again after it. */
    const restartInTown = async ({ isCutOff }: { isCutOff: boolean }) => {
      const run = startApp();
      const { deps, mine, sim, memory } = run;
      const after = createAfterRestart({
        // As the app has them (app-memory.ts)
        memories: [
          { forgetGame: memory.gameRestarted },
          { forgetGame: deps.left.gameRestarted },
        ],
        latest: deps.save.latest,
        queue: () => [{ itemId: ITEM }],
        log: deps.log,
        savedOf: deps.savedOf,
      });
      deps.beforeMode = () => after.beforeMode(ITEM, deps);
      deps.keepWayHome = () => after.cutOff(ITEM, true);
      const { sawTries } = deps;
      deps.sawTries = () => {
        deps.sawTries = sawTries;
        throw new OperationCancelledError();
      };
      await expect(run.run()).rejects.toThrow(OperationCancelledError);
      after.cutOff(ITEM, isCutOff);
      expect(after.keepsWayHome()).toBe(isCutOff);

      after.gameRestarted();
      after.characterBack("same");
      mine.showTown();
      expect(sim.world.state).toMatchObject({ map: TOWN, auto: "off" });
      expect(onDisk()).toMatchObject({
        stranded: { on: [TOWN], home: AWAY, auto: "on" },
      });
      // Nothing is due any more, and the restarted game writes a Save
      memory.sawTries({ left: 0, seenAt: mine.now(), saveClock: null });
      sim.world.saves.push(MINUTE_MS);
      return { ...run, after };
    };
    const isForgotten = ({
      deps,
      after,
    }: Awaited<ReturnType<typeof restartInTown>>) => {
      expect(deps.left.get()).toBeNull();
      expect(existsSync(file())).toBe(false);
      expect(after.keepsWayHome()).toBe(false);
    };

    test("the next Run brings the character home with AUTO on, also with nothing due", async () => {
      const run = await restartInTown({ isCutOff: false });
      expect((await run.run()).work.kind).toBe("nothingDue");
      run.isHome();
      expect(run.sim.world.state.teleportedTo).toEqual([TOWN, AWAY]);
      isForgotten(run);
    });

    test("a character that stands on none of the record's maps goes nowhere, and the record is dropped", async () => {
      const run = await restartInTown({ isCutOff: false });
      run.sim.world.state.map = ELSEWHERE;
      await run.run();
      expect(run.sim.world.state).toMatchObject({
        map: ELSEWHERE,
        auto: "off",
        teleportedTo: [TOWN],
      });
      isForgotten(run);
    });

    test("a character the game put on its own map gets AUTO back, and the record is dropped (#759)", async () => {
      const run = await restartInTown({ isCutOff: false });
      run.sim.world.state.map = AWAY;
      await run.run();
      run.isHome();
      expect(run.sim.world.state.teleportedTo).toEqual([TOWN]);
      expect(run.log()).toContain(
        "AUTO was on before the Game restart: set back"
      );
      isForgotten(run);
    });

    test("a Run that was cut off is brought home once, not by its way home and the record both", async () => {
      const run = await restartInTown({ isCutOff: true });
      expect((await run.run()).work.kind).toBe("nothingDue");
      run.isHome();
      expect(run.sim.world.state.teleportedTo).toEqual([TOWN, AWAY]);
      expect(run.log()).toContain("the last Run was cut off");
      expect(run.log()).not.toContain("an earlier Run");
      isForgotten(run);

      const inputs = run.sim.world.input().length;
      await run.run();
      expect(run.sim.world.input()).toHaveLength(inputs);
      run.isHome();
    });
  });
});

describe("a screen that cannot be cleared before the trip (#749)", () => {
  test("ends the Cycle failed: no input after the Escapes, and no try", async () => {
    const run = setUp();
    let cleared = 0;
    run.deps.clearScreen = async () => {
      cleared++;
      return false;
    };
    const next = await run.run();
    expect(cleared).toBe(1);
    run.noInput();
    run.isHome();
    expect(run.mine.starts).toEqual([]);
    expect(run.deps.left.get()).toBeNull();
    expect(next.work).toEqual(failed("the game menu is still open"));
    expect(run.comesBackIn(next)).toBe(5);
    expect(run.summaries).toHaveLength(1);
    expect(run.summaries[0]).toMatchObject({
      ended: "failed",
      why: expect.stringContaining("the game menu is still open"),
      games: [],
      bought: [],
      before: { auto: null },
      after: { auto: null },
    });
  });
});

describe("AUTO in the summary (#749)", () => {
  test.each(["on", "off"] as const)(
    "%s before the trip, and left so",
    async (auto) => {
      const run = setUp({ auto });
      await run.run();
      expect(run.sim.world.state).toMatchObject({ map: AWAY, auto });
      expect(run.summaries[0]).toMatchObject({
        ended: "done",
        before: { auto },
        after: { auto },
      });
      expect(run.log()).toContain(
        `AUTO was ${auto} before the trip, and is left ${auto}`
      );
    }
  );

  test("a Cycle that was stopped away from home says only what it read", async () => {
    const run = setUp();
    run.deps.sawTries = () => {
      throw new OperationCancelledError();
    };
    await expect(run.run()).rejects.toThrow(OperationCancelledError);
    expect(run.summaries[0]).toMatchObject({
      ended: "stopped",
      before: { auto: "on" },
      after: { auto: null },
    });
  });
});
