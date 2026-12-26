// The `buy` mode from the press to the character back on its map, on a
// stand-in for the Upgrades tab (#570).

import { describe, expect, test } from "bun:test";
import { parseMinehead } from "@/parsers/minehead";
import { upgradeCost, withLevels } from "@/shared/minehead/rules";
import type { RawJson } from "@/types/raw-json";
import type { MineheadBuy, MineheadMeasured } from "@/types/scripts";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { createAfterRestart } from "../../_shared/away/after-restart";
import { createLeftCharacter } from "../../_shared/away/left-character";
import { type BuyDeps, runMineheadBuys } from "./buy";
import { closeScreen } from "./game-end";
import { type LevelsAhead, savedForBuys } from "./minehead-account";
import { isScreenOpen } from "./opponent-tab";
import {
  createUpgradesSim,
  type UpgradesSimOptions,
} from "./testing/upgrades-sim";
import type { UntouchedUpgrades } from "./untouched-upgrades";

const ACCOUNT = parseMinehead(sampleSave)!;
const HOME = 251;

const saveOf = (levels: readonly (number | null)[], map: number): RawJson => {
  const research = JSON.parse(sampleSave.data.Research) as unknown[][];
  research[8] = [...levels];
  return {
    ...sampleSave,
    data: {
      ...sampleSave.data,
      Research: JSON.stringify(research),
      CurrentMap_2: map,
    },
  } as unknown as RawJson;
};

/** The next levels of these upgrades with what they cost, as a plan has it. */
const listOf = (...upgrades: number[]): MineheadBuy[] => {
  let account = ACCOUNT;
  return upgrades.map((upgrade) => {
    const cost = upgradeCost(upgrade, account, 50)!;
    account = withLevels(account, upgrade, 1);
    return { upgrade, level: account.upgradeLevels[upgrade]!, cost };
  });
};

/** Base Damage I twice, then Moar Moar Multi's, further down. */
const LIST = listOf(0, 0, 13);

const setUp = (
  given: Partial<UpgradesSimOptions> & {
    /** What was bought is not known at the next press, as after a restart of
     *  the app. */
    isForgetful?: boolean;
  } = {}
) => {
  const sim = createUpgradesSim({
    account: ACCOUNT,
    currency: 6_250_000,
    save: saveOf,
    ...given,
  });
  const order: string[] = [];
  const kept: UntouchedUpgrades[] = [];
  const frames: string[] = [];
  const measured: MineheadMeasured[] = [];
  let ahead: LevelsAhead = null;
  let stoppedAt: number | null = null;
  const deps: BuyDeps = {
    ...sim.deps,
    savedOf: (snapshot) =>
      savedForBuys(snapshot, given.isForgetful ? null : ahead),
    clearScreen: async () => {
      if (await isScreenOpen(sim.deps.game)) {
        await closeScreen(sim.deps);
      }
      return sim.deps.clearScreen();
    },
    memory: {
      buyingStoppedAt: () => stoppedAt,
      measured: () => measured.at(-1) ?? null,
      measure: (seen) => void measured.push(seen),
      levelsBought: ({ levels }) => {
        ahead = levels;
      },
    },
    untouched: {
      keep: (upgrades) => {
        order.push(`keep with ${sim.state.bought.length} bought`);
        if (kept.length > 0) {
          return "there";
        }
        kept.push(upgrades);
        return "kept";
      },
      drop: () => void kept.pop(),
    },
    left: createLeftCharacter(),
    finish: async () => void order.push("finish"),
    beforeMode: async () => ({}),
    keepFrame: async (why) => void frames.push(why),
  };
  return {
    ...sim,
    deps,
    order,
    kept,
    frames,
    measured,
    stopBuying: () => {
      stoppedAt = 1;
    },
    log: () => sim.logs.join("\n"),
    buy: (list: readonly MineheadBuy[] = LIST) => runMineheadBuys(deps, list),
  };
};
type Run = ReturnType<typeof setUp>;

const isHome = ({ character, state }: Run): void => {
  expect(character).toMatchObject({ map: HOME, auto: "on" });
  expect(state.open).toBe(false);
};

describe("a Run", () => {
  test("buys the list in its order and brings the character back", async () => {
    const run = setUp();
    await run.buy();
    expect(run.state.bought).toEqual([0, 0, 13]);
    expect(run.buyClicks()).toBe(3);
    expect(run.order[0]).toBe("finish");
    expect(run.character.teleportedTo).toEqual([300, HOME]);
    isHome(run);
    expect(run.logs.filter((line) => !line.startsWith("info"))).toEqual([]);
    expect(run.log()).toContain("bought 3 of the 3 levels on the list");
    const damage = /base damage 5,870 became (\S+), predicted (\S+)$/m.exec(
      run.log()
    );
    expect(damage).not.toBeNull();
    expect(
      Math.abs(
        Number(damage![1]!.replace(",", "")) -
          Number(damage![2]!.replace(",", ""))
      )
    ).toBeLessThanOrEqual(1);
  });

  test("needs no trip to see that this app bought all of it", async () => {
    const run = setUp();
    await run.buy();
    await run.buy();
    expect(run.character.teleportedTo).toEqual([300, HOME]);
    expect(run.log()).toContain("every level on the list is bought already");
  });

  test("clicks nothing twice when it is pressed again with the same list", async () => {
    const run = setUp({ isForgetful: true });
    await run.buy();
    // The last Save is from before the first press.
    await run.buy();
    expect(run.state.bought).toEqual([0, 0, 13]);
    expect(run.buyClicks()).toBe(3);
    expect(run.log()).toContain("Base Damage I to 97 is bought already");
  });

  test("reaches every upgrade there is, and the last level of one", async () => {
    const run = setUp({ currency: 9e14 });
    run.state.opened = 29;
    await run.buy(listOf(28, 10, 19, 0));
    expect(run.state.bought).toEqual([28, 10, 19, 0]);
    isHome(run);
  });

  test("clicks the bar and the tab again when the game loses a click", async () => {
    const run = setUp({ lostOthers: 1 });
    await run.buy();
    expect(run.state.bought).toEqual([0, 0, 13]);
  });

  test("ends when the Mine Currency is over", async () => {
    const run = setUp({ currency: 50_000 });
    await run.buy();
    expect(run.state.bought).toEqual([0, 0]);
    expect(run.log()).toContain("bought 2 of the 3 levels");
    expect(run.log()).toMatch(/Moar Moar Multi's to 1 costs .* is left/);
    isHome(run);
  });
});

describe("a click", () => {
  test("that the game lost is sent again, and buys once", async () => {
    const run = setUp({ fault: (click) => (click <= 2 ? "lost" : undefined) });
    await run.buy(LIST.slice(0, 1));
    expect(run.buyClicks()).toBe(3);
    expect(run.state.bought).toEqual([0]);
  });

  test("is sent three times at most", async () => {
    const run = setUp({ fault: () => "lost" });
    await expect(run.buy()).rejects.toThrow("took none of 3 clicks");
    expect(run.buyClicks()).toBe(3);
    expect(run.log()).not.toContain("is not known");
    // Nothing was bought, so the first buy is still to come
    expect(run.kept).toEqual([]);
    isHome(run);
  });

  test("that shows late is waited for", async () => {
    const run = setUp({ fault: () => 1200 });
    await run.buy();
    expect(run.buyClicks()).toBe(3);
    expect(run.state.bought).toEqual([0, 0, 13]);
  });

  test("that shows only after the last one was given up still counts", async () => {
    const run = setUp({ fault: (click) => (click === 3 ? 2000 : "lost") });
    await run.buy(LIST.slice(0, 1));
    expect(run.state.bought).toEqual([0]);
    expect(run.log()).toContain("bought 1 of the 1 levels");
  });

  test("that shows after the next one ends the mode: two levels were bought", async () => {
    const run = setUp({ fault: (click) => (click === 1 ? 1700 : 100) });
    await expect(run.buy(LIST.slice(0, 1))).rejects.toThrow("buying stops");
    expect(run.buyClicks()).toBe(2);
    expect(run.log()).toContain("the row shows Base Damage I, level 98");
    isHome(run);
  });
});

describe("nothing is clicked", () => {
  const refused = async (
    change: (run: Run) => void,
    why: string,
    list: readonly MineheadBuy[] = LIST
  ) => {
    const run = setUp();
    change(run);
    await expect(run.buy(list)).rejects.toThrow(why);
    expect(run.buyClicks()).toBe(0);
    expect(run.switchClicks).toEqual([]);
    expect(run.kept).toEqual([]);
    expect(run.frames).toEqual(["buy-stopped"]);
    isHome(run);
  };

  test("while the Minehead Doubler switch is on", () =>
    refused(
      ({ state }) => (state.switchOn = true),
      "Minehead Doubler switch is on"
    ));

  test("when the switch cannot be told", () =>
    refused(({ state }) => (state.covered = true), "cannot be told"));

  test("when the level is not the one before", () =>
    refused(({ state }) => (state.levels[0] = 94), "is not one level below"));

  test("when the cost is another", () =>
    refused(() => {}, "has another cost", [
      { ...LIST[0]!, cost: LIST[0]!.cost * 1.02 },
    ]));

  test("on a row that Research has not opened", () =>
    refused(({ state }) => (state.opened = 13), "no row reads", listOf(13)));
});

describe("the mode ends", () => {
  const isIdle = (run: Run): void => {
    expect(run.buyClicks()).toBe(0);
    expect(run.character.teleportedTo).toEqual([]);
    expect(run.kept).toEqual([]);
  };

  test("with nothing bought while buying is stopped, a game finished first", async () => {
    const run = setUp();
    run.deps.finish = async () => {
      run.order.push("finish");
      run.stopBuying();
    };
    await run.buy();
    isIdle(run);
    expect(run.order).toEqual(["finish"]);
    expect(run.log()).toContain("buying is stopped");
  });

  test("with an empty list, and with one that is bought by the Save", async () => {
    const run = setUp();
    await run.buy([]);
    expect(run.log()).toContain("the list is empty");
    await run.buy([{ ...LIST[0]!, level: 96 }]);
    expect(run.log()).toContain("every level on the list is bought already");
    isIdle(run);
  });

  test.each([
    [[{ upgrade: 29, level: 1, cost: 5 }]],
    [[{ upgrade: 6, level: 8, cost: 5 }]],
    [[{ upgrade: 0, level: 97, cost: Number.NaN }]],
    [[LIST[0]!, LIST[0]!]],
    ["no list" as never],
  ])("at a list no plan makes: %j", async (list) => {
    const run = setUp();
    await expect(run.buy(list)).rejects.toThrow("the list is not valid");
    isIdle(run);
    expect(run.order).toEqual([]);
  });

  test("when a buy took more Mine Currency than its cost", async () => {
    const run = setUp({ takes: (cost) => cost + 100_000 });
    await expect(run.buy()).rejects.toThrow("the costs leave");
    expect(run.state.bought).toEqual([0]);
    isHome(run);
  });

  test("when a buy took none", async () => {
    const run = setUp({ currency: 100_000, takes: () => 0 });
    await expect(run.buy()).rejects.toThrow("the costs leave");
    expect(run.state.bought).toEqual([0]);
  });

  test("when the switch is turned on in the middle", async () => {
    const run = setUp({
      onCall: (_, state) => {
        state.switchOn = state.bought.length === 1;
      },
    });
    await expect(run.buy()).rejects.toThrow("Minehead Doubler switch");
    expect(run.buyClicks()).toBe(1);
  });
});

test("the Untouched upgrades are kept before the first buy", async () => {
  const run = setUp();
  await run.buy();
  expect(run.order).toEqual([
    "finish",
    "keep with 0 bought",
    "keep with 1 bought",
    "keep with 2 bought",
  ]);
  expect(run.kept).toHaveLength(1);
  expect(run.kept[0]).toMatchObject({
    upgradeLevels: ACCOUNT.upgradeLevels,
    doubledUpgrades: [],
  });
});

describe("what the tab showed is kept for the next plan", () => {
  test("the numbers over the rows, with the levels after the buys", async () => {
    const run = setUp();
    await run.buy();
    expect(run.measured).toHaveLength(1);
    const [{ baseDamage, currencyPerHour, serverCost, account }] =
      run.measured as [MineheadMeasured];
    expect(baseDamage).toBeGreaterThan(5870);
    expect(currencyPerHour).toBe(11_541);
    expect(account.upgradeLevels[0]).toBe(ACCOUNT.upgradeLevels[0]! + 2);
    // The cost of Moar Moar Multi's fits the assumed one
    expect(serverCost).toBe(1.31);
  });

  test("another server value ends the buying, and the next list has it", async () => {
    const run = setUp({ serverCost: 1.35 });
    await expect(run.buy()).rejects.toThrow("has another cost");
    expect(run.state.bought).toEqual([0, 0]);
    expect(run.measured.at(-1)!.serverCost).toBe(1.35);
    expect(run.measured.at(-1)!.baseDamage).toBe(5870);
    expect(run.measured.at(-1)!.account.upgradeLevels[0]).toBe(
      ACCOUNT.upgradeLevels[0]
    );
    isHome(run);
  });

  test("Mine Currency per hour that does not read is said", async () => {
    const run = setUp({ perHour: null });
    await run.buy();
    expect(run.state.bought).toEqual([0, 0, 13]);
    expect(run.log()).toContain("the Mine Currency per hour does not read");
    expect(run.measured.at(-1)!.currencyPerHour).toBeNull();
  });
});

test("they hold what the screen shows, where the Save is older", async () => {
  const run = setUp();
  run.state.levels[0] = 97;
  await run.buy();
  expect(run.state.bought).toEqual([0, 13]);
  expect(run.kept[0]!.upgradeLevels[0]).toBe(97);
});

test("a character left in town is brought back also with nothing to buy", async () => {
  const run = setUp({
    onCall: (_, state) => {
      if (state.bought.length === 1) {
        throw new OperationCancelledError();
      }
    },
  });
  await expect(run.buy()).rejects.toThrow(OperationCancelledError);
  run.state.bought.length = 0;
  run.stopBuying();
  await run.buy();
  expect(run.buyClicks()).toBe(1);
  expect(run.log()).toContain("buying is stopped");
  isHome(run);
});

test("nothing is bought when they cannot be kept", async () => {
  const run = setUp();
  const keep = (): never => {
    throw new Error("the disk is full");
  };
  await expect(
    runMineheadBuys({ ...run.deps, untouched: { keep, drop: () => {} } }, LIST)
  ).rejects.toThrow("the disk is full");
  expect(run.buyClicks()).toBe(0);
  isHome(run);
});

test("a stop leaves the character, and the next press brings it back", async () => {
  let isStopped = false;
  const run = setUp({
    onCall: (_, state) => {
      if (!isStopped && state.bought.length === 1) {
        isStopped = true;
        throw new OperationCancelledError();
      }
    },
  });
  await expect(run.buy()).rejects.toThrow(OperationCancelledError);
  expect(run.character).toMatchObject({ map: 300, auto: "off" });
  expect(run.log()).toContain("whether Base Damage I to 97 was bought");
  await run.buy();
  expect(run.state.bought).toEqual([0, 0, 13]);
  isHome(run);
});

test("a Run cut off in town is brought home first, and buys only what is left", async () => {
  const ITEM = "item-1";
  let isCut = false;
  const run = setUp({
    onCall: (_, state) => {
      if (!isCut && state.bought.length === 1) {
        isCut = true;
        throw new OperationCancelledError();
      }
    },
  });
  const after = createAfterRestart({
    memories: [],
    latest: run.deps.save.latest,
    queue: () => [{ itemId: ITEM }],
    log: run.deps.log,
    savedOf: savedForBuys,
  });
  const once = async () => {
    await runMineheadBuys(
      {
        ...run.deps,
        beforeMode: () => after.beforeMode(ITEM, run.deps),
      },
      LIST
    );
  };
  await expect(once()).rejects.toThrow(OperationCancelledError);
  after.cutOff(ITEM, true);
  expect(after.keepsWayHome()).toBe(true);
  after.gameRestarted();
  expect(run.deps.left.get()).toMatchObject({ home: HOME, auto: "on" });
  run.state.open = false;
  // The first is the one nobody knows the age of (#411)
  run.saves.push(1000, 60_000);
  await once();
  expect(run.state.bought).toEqual([0, 0, 13]);
  expect(run.character.teleportedTo).toEqual([300, HOME, 300, HOME]);
  isHome(run);
  expect(after.keepsWayHome()).toBe(false);
  expect(run.deps.left.get()).toBeNull();
});
