// The `coins` mode on a fake Game that answers clicks as the game's code does
// (#706). The day's share must hold on every way through.

import { describe, expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import {
  ALCHEMY_DEFAULTS,
  type AlchemySettings,
} from "../../../../shared/alchemy/settings";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import type { CoinDay } from "./coin-day";
import { runCoins } from "./coins-mode";
import { createAlchemyMemory } from "./memory";
import { answerAlchemy } from "./planning-job";
import { alchemySave, type SavedAccount } from "./testing/alchemy-save";
import { createAlchemySim, type SimOptions } from "./testing/alchemy-sim";
import type { PayToWinState } from "./testing/pay-to-win-sim";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const DAY_S = 24 * 60 * 60;
const CLOCK = { time: NOW / 1000, toReset: 3600 };
const RESET = NOW + 60 * MINUTE;

/** All at their highest, for a player whose best Alchemy level is 0. */
const full = (): PayToWinState["levels"] => ({
  cauldron: Array.from({ length: 12 }, (_, i) => [150, 125, 100][i % 3]!),
  liquid: Array.from({ length: 8 }, (_, i) => [100, 80][i % 2]!),
  vials: [15, 45],
  player: [0, 0],
});
const levelsWith = (
  change: Partial<Record<keyof PayToWinState["levels"], [number, number][]>>
): PayToWinState["levels"] => {
  const levels = full();
  for (const [part, places] of Object.entries(change)) {
    for (const [place, level] of places) {
      levels[part as keyof PayToWinState["levels"]][place] = level;
    }
  }
  return levels;
};
const rows = (levels: PayToWinState["levels"]) =>
  structuredClone([
    levels.cauldron,
    levels.liquid,
    levels.vials,
    levels.player,
  ]);

/** New Bubble of the third cauldron, for 3,200 and then more. */
const ONE = levelsWith({ cauldron: [[7, 0]] });

type Setup = Omit<Partial<SimOptions>, "levels" | "save" | "payToWin"> & {
  paid?: PayToWinState["levels"];
  coins?: number;
  /** What the Save says, where the game shows something else. */
  saved?: Partial<SavedAccount>;
  settings?: Partial<AlchemySettings>;
  day?: CoinDay | null;
};

const setUp = ({
  paid = ONE,
  // 10% are enough for the first level only.
  coins = 40_000,
  saved,
  settings,
  day = null,
  ...options
}: Setup = {}) => {
  const levels = { 0: 1 };
  const save = alchemySave({
    levels,
    paid: rows(paid),
    coins,
    clock: CLOCK,
    boron: 0,
    builtAt: NOW - MINUTE,
    ...saved,
  });
  const sim = createAlchemySim({
    save,
    levels,
    left: 0,
    discounts: parseAlchemy(save)!.discounts,
    at: "world",
    payToWin: { levels: paid, coins },
    ...options,
  });
  const disk: { day: CoinDay | null; fails: "read" | "write" | null } = {
    day,
    fails: null,
  };
  /** The day as it was on disk at each click on a button that buys. */
  const atBuy: (number | undefined)[] = [];
  const coinDay = {
    read: () => {
      if (disk.fails === "read") {
        throw new Error("no access");
      }
      return disk.day;
    },
    write: (next: CoinDay) => {
      if (disk.fails === "write") {
        throw new Error("disk full");
      }
      disk.day = next;
    },
  };
  const memory = createAlchemyMemory(undefined, NOW - 10 * MINUTE);
  const run = (more: Partial<typeof sim.deps> = {}) => {
    const deps = { ...sim.deps, ...more };
    return runCoins(
      {
        ...deps,
        game: {
          ...deps.game,
          click: async (...args) => {
            const before = sim.state.clicks.length;
            await deps.game.click(...args);
            if (sim.state.clicks[before]?.startsWith("pay buy")) {
              atBuy.push(disk.day?.spent);
            }
          },
        },
        memory,
        coinDay,
        plan: async (request) => answerAlchemy(request),
      },
      { ...ALCHEMY_DEFAULTS, ...settings }
    );
  };
  return {
    ...sim,
    memory,
    run,
    disk,
    atBuy,
    said: () => sim.logs.join("\n"),
    buys: () => sim.state.clicks.filter((one) => one.startsWith("pay buy")),
    levels: () => sim.state.payToWin!.levels,
    coins: () => sim.state.payToWin!.coins,
  };
};

const failure = (run: Promise<void>): Promise<Error> =>
  run.then(
    () => new Error("it did not fail"),
    (error: Error) => error
  );

describe("what the rules name", () => {
  test("is bought up to the day's share, which is on disk before the click", async () => {
    const game = setUp();
    await game.run();
    expect(game.levels().cauldron[7]).toBe(1);
    expect(game.coins()).toBe(36_800);
    expect(game.buys()).toEqual(["pay buy cauldron"]);
    expect(game.atBuy).toEqual([3200]);
    expect(game.disk.day).toEqual({
      reset: RESET,
      atFirstLook: 40_000,
      spent: 3200,
    });
    expect(game.state.at).toBe("world");
    expect(game.state.clicks).not.toContain("other");
    expect(game.said()).not.toMatch(/warn|error/);
    expect(game.logs.at(-1)).toContain("bought 1 Pay 2 Win level");
    await game.run();
    expect(game.buys()).toHaveLength(1);
  });

  test("is picked in every part, with another one picked before", async () => {
    const paid = levelsWith({
      cauldron: [
        [2, 99],
        [9, 149],
      ],
      liquid: [
        [1, 79],
        [6, 99],
      ],
      vials: [
        [0, 14],
        [1, 44],
      ],
    });
    const game = setUp({
      paid,
      coins: 1e12,
      settings: { coinShare: 100 },
    });
    await game.run();
    // Regen of the fourth liquid does nothing before a level of 120.
    const all = full();
    expect(game.levels()).toEqual({
      ...all,
      liquid: all.liquid.with(6, 99),
    });
    expect(game.buys()).toHaveLength(5);
    expect(1e12 - game.coins()).toBe(game.disk.day!.spent);
  });
});

describe("the count of the day", () => {
  test("holds over Runs and app starts", async () => {
    const day = { reset: RESET, atFirstLook: 40_000, spent: 900 };
    const game = setUp({ day });
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.disk.day).toEqual(day);
    expect(game.logs[0]).toContain("more than is left of the 10% a day");
  });

  test("starts over after the reset only", async () => {
    const day = {
      reset: RESET - DAY_S * 1000,
      atFirstLook: 40_000,
      spent: 4000,
    };
    const game = setUp({ day });
    await game.run();
    expect(game.buys()).toHaveLength(1);
    expect(game.disk.day!.spent).toBe(3200);
  });

  test("stays through a Game restart", async () => {
    const game = setUp();
    await game.run();
    game.memory.forgetGame(NOW);
    await game.run();
    expect(game.buys()).toHaveLength(1);
    expect(game.disk.day!.spent).toBe(3200);
    expect(game.said()).toContain("the game was started");
  });

  test("that cannot be read or written: nothing is bought", async () => {
    for (const fails of ["read", "write"] as const) {
      const game = setUp();
      game.disk.fails = fails;
      await game.run();
      expect(game.state.clicks).toEqual([]);
      expect(game.logs[0]).toMatch(
        /the coins of the day cannot be (read|written)/
      );
    }
    // The day is there already, and the disk is full by the purchase.
    const game = setUp({
      day: { reset: RESET, atFirstLook: 40_000, spent: 0 },
    });
    game.disk.fails = "write";
    expect((await failure(game.run())).message).toContain("disk full");
    expect(game.buys()).toEqual([]);
    expect(game.state.at).toBe("world");
  });
});

describe("no input, and why", () => {
  test.each<[string, Setup, string]>([
    ["all at the highest", { paid: full() }, "every level is at its highest"],
    ["too few coins", { coins: 9000 }, "more than is left of the 10% a day"],
    [
      "coins that do not read",
      { saved: { coins: undefined } },
      "does not say the coins held",
    ],
    [
      "an unknown reset",
      { saved: { clock: undefined } },
      "does not say when the day ends",
    ],
  ])("%s", async (_, setup, why) => {
    const game = setUp(setup);
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.logs).toHaveLength(1);
    expect(game.logs[0]).toContain(why);
  });
});

describe("what does not stand as planned", () => {
  test("another price buys nothing", async () => {
    const game = setUp({ asksCoins: (coins) => coins - 1 });
    await game.run();
    expect(game.buys()).toEqual([]);
    expect(game.said()).toContain("another price than was worked out");
    expect(game.disk.day!.spent).toBe(0);
  });

  test("a level raised since the Save is planned anew", async () => {
    const paid = levelsWith({ cauldron: [[7, 1]] });
    const game = setUp({ paid, saved: { paid: rows(ONE) }, coins: 37_000 });
    await game.run();
    // The second level costs more than 10%.
    expect(game.buys()).toEqual([]);
    expect(game.levels().cauldron[7]).toBe(1);
  });

  test.each(["pick", "paid level", "coins", "buy"])(
    "nothing is bought while the read of the %s is covered",
    async (read) => {
      const game = setUp({ covered: (one) => one === read });
      await game.run().catch(() => {});
      expect(game.buys()).toEqual([]);
      expect(game.disk.day!.spent).toBe(0);
      expect(game.said()).toContain("leave High-IQ New Bubble out");
      expect(game.state.at).toBe("world");
    }
  );
});

describe("input that does not land", () => {
  test("a lost purchase is sent again, three times at the most, and not counted", async () => {
    const once = setUp({
      loses: (click, nth) => click.startsWith("pay buy") && nth === 1,
    });
    await once.run();
    expect(once.buys()).toHaveLength(2);
    expect(once.levels().cauldron[7]).toBe(1);
    expect(once.disk.day!.spent).toBe(3200);
    const always = setUp({ loses: (click) => click.startsWith("pay buy") });
    await always.run();
    expect(always.buys()).toHaveLength(3);
    expect(always.disk.day!.spent).toBe(0);
    expect(always.said()).toContain("nothing was bought after 3 clicks");
  });

  test("a late purchase is never sent twice", async () => {
    const game = setUp({
      late: (click) => (click.startsWith("pay buy") ? 3600 : 0),
    });
    await game.run();
    expect(game.buys()).toHaveLength(1);
    expect(game.disk.day!.spent).toBe(3200);
  });

  test("without the upgrade picked nothing is bought", async () => {
    const game = setUp({ loses: (click) => click.startsWith("pay up") });
    await game.run();
    expect(game.buys()).toEqual([]);
    expect(game.said()).toContain("it cannot be picked");
  });
});

test("a stop at any click never spends more than the share, nor forgets it", async () => {
  const whole = setUp();
  await whole.run();
  const clicks = whole.state.clicks.length;
  let countedOnly = 0;
  for (let stop = 1; stop < clicks; stop++) {
    const game = setUp();
    const { click } = game.deps.game;
    let sent = 0;
    const error = await failure(
      game.run({
        game: {
          ...game.deps.game,
          click: async (...args) => {
            if (sent === stop) {
              throw new OperationCancelledError();
            }
            sent++;
            await click(...args);
          },
        },
      })
    );
    expect(error).toBeInstanceOf(OperationCancelledError);
    expect(game.state.clicks.length).toBe(stop);
    const isCounted = game.disk.day!.spent === 3200;
    const isBought = game.buys().length === 1;
    expect(game.disk.day!.spent).toBe(isCounted ? 3200 : 0);
    // A click that was stopped may have been sent: it stays counted.
    expect(isCounted || !isBought).toBe(true);
    const isLost = isCounted && !isBought;
    countedOnly += isLost ? 1 : 0;
    game.state.at = "world";
    await game.run();
    expect(game.levels().cauldron[7]).toBe(isLost ? 0 : 1);
    expect(game.buys()).toHaveLength(isLost ? 0 : 1);
    expect(game.disk.day!.spent).toBe(3200);
  }
  expect(countedOnly).toBe(1);
});
