// The `liquids` mode on a fake Game that answers clicks as the game's code does
// (#702).

import { describe, expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import { liquidLevelPrice } from "../../../../shared/alchemy/liquid-jobs";
import { ALCHEMY_DEFAULTS } from "../../../../shared/alchemy/settings";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import {
  type LiquidsHalf,
  MOST_OVERFLOW_CLICKS,
  runLiquids,
} from "./liquids-mode";
import { createAlchemyMemory } from "./memory";
import { answerAlchemy } from "./planning-job";
import {
  alchemySave,
  type SavedAccount,
  type SimLiquidLevels,
} from "./testing/alchemy-save";
import { createAlchemySim, type SimOptions } from "./testing/alchemy-sim";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

const at = (level = 0, progress = 0) => ({ level, progress });
const NOTHING: SimLiquidLevels = { cap: at(), rate: at() };
const only = (
  liquid: number,
  more: Partial<SimLiquidLevels>
): SimLiquidLevels[] =>
  Array.from({ length: 4 }, () => NOTHING).with(liquid, {
    ...NOTHING,
    ...more,
  });
/** Two levels of the first liquid's Cap are paid. */
const TWO_PAID = only(0, {
  cap: at(0, liquidLevelPrice(0) + liquidLevelPrice(1)),
});

type Setup = Omit<Partial<SimOptions>, "levels" | "save"> & {
  /** What the Save says, where the game shows something else. */
  saved?: Partial<SavedAccount>;
  equinox?: number;
};

const setUp = ({
  saved,
  liquidLevels = TWO_PAID,
  liquids = [50, 50, 50, 50],
  equinox = 6,
  ...options
}: Setup = {}) => {
  const levels = { 0: 1 };
  const save = alchemySave({
    levels,
    posts: ["none", "none"],
    liquids,
    liquidLevels,
    equinox,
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
    liquids,
    liquidLevels,
    ...options,
  });
  const memory = createAlchemyMemory(undefined, NOW - 10 * MINUTE);
  const run = (
    more: Partial<typeof sim.deps> = {},
    halves?: readonly LiquidsHalf[]
  ) =>
    runLiquids(
      {
        ...sim.deps,
        ...more,
        memory,
        plan: async (request) => answerAlchemy(request),
      },
      ALCHEMY_DEFAULTS,
      halves
    );
  return {
    ...sim,
    memory,
    run,
    said: () => sim.logs.join("\n"),
    count: (click: string) =>
      sim.state.clicks.filter((one) => one === click).length,
  };
};

const failure = (run: Promise<void>): Promise<Error> =>
  run.then(
    () => new Error("it did not fail"),
    (error: Error) => error
  );

describe("levels that are paid already", () => {
  test("take one click for each upgrade", async () => {
    const game = setUp({
      liquidLevels: only(0, {
        cap: at(0, liquidLevelPrice(0) + liquidLevelPrice(1)),
      }).with(2, { ...NOTHING, rate: at(10, liquidLevelPrice(10)) }),
    });
    await game.run();
    expect(game.count("decant")).toBe(2);
    expect(game.state.liquidLevels[0]!.cap).toEqual(at(2, 1));
    expect(game.state.liquidLevels[2]!.rate).toEqual(at(11, 1));
    expect(game.state.liquids).toEqual([49, 50, 49, 50]);
    expect(game.state.clicks).not.toContain("place");
    expect(game.state.clicks).not.toContain("other");
    expect(game.state.at).toBe("world");
    expect(game.said()).not.toMatch(/warn|error/);
    expect(game.logs.at(-1)).toContain("at most 4 liquid");
    expect(game.logs.at(-1)).toContain("Cap of liquid 1: level 0 to 2");
    // The Save still says that they are to come.
    await game.run();
    expect(game.count("decant")).toBe(2);
    expect(game.logs.at(-1)).toContain("no stored progress");
  });

  test("count as two liquids when the game takes two", async () => {
    const game = setUp({ takes: () => 2 });
    await game.run();
    expect(game.count("decant")).toBe(1);
    expect(game.state.liquids[0]).toBe(48);
    expect(game.logs.at(-1)).toContain("at most 2 liquid");
  });

  test("take one click for 25 levels", async () => {
    const game = setUp({ liquidLevels: only(1, { rate: at(0, 7500) }) });
    await game.run();
    expect(game.state.liquidLevels[1]!.rate.level).toBeGreaterThan(25);
    expect(game.count("decant")).toBe(2);
  });

  test("a lost click is sent again, up to three times", async () => {
    const once = setUp({ loses: (click, n) => click === "decant" && n === 1 });
    await once.run();
    expect(once.state.liquidLevels[0]!.cap.level).toBe(2);
    expect(once.count("decant")).toBe(2);
    const always = setUp({ loses: (click) => click === "decant" });
    await always.run();
    expect(always.count("decant")).toBe(3);
    expect(always.said()).toContain("leave Cap of liquid 1 out");
    expect(always.state.at).toBe("world");
  });

  test("a late click is waited for", async () => {
    const game = setUp({ late: (click) => (click === "decant" ? 3000 : 0) });
    await game.run();
    expect(game.count("decant")).toBe(1);
    expect(game.state.liquidLevels[0]!.cap.level).toBe(2);
  });

  test("nothing is sent into another liquid or upgrade", async () => {
    const other = setUp({
      onClick: (click, state) => {
        if (click === "cap") {
          state.picked = { at: "liquid", liquid: 1 };
        }
      },
    });
    await other.run();
    expect(other.count("decant")).toBe(0);
    expect(other.said()).toContain("leave Cap of liquid 1 out");
    const lost = setUp({ loses: (click) => click === "cap" });
    await lost.run();
    expect(lost.count("decant")).toBe(0);
    expect(lost.said()).toContain("nothing changed after 3 clicks");
  });

  test.each(["liquid level", "decant", "liquid"])(
    "nothing is sent while the read of the %s is covered",
    async (read) => {
      const game = setUp({ covered: (one) => one === read });
      await game.run();
      expect(game.count("decant")).toBe(0);
      expect(game.said()).toContain("leave Cap of liquid 1 out");
      expect(game.state.at).toBe("world");
    }
  );

  test("two that do not read in a row end the Run", async () => {
    const game = setUp({
      liquidLevels: [
        { cap: at(0, 3), rate: at(0, 3) },
        NOTHING,
        NOTHING,
        NOTHING,
      ],
      covered: (one) => one === "liquid level",
    });
    expect((await failure(game.run())).message).toContain("in a row");
    expect(game.count("decant")).toBe(0);
    expect(game.state.at).toBe("world");
  });

  test("a level the game raised since is not paid for again", async () => {
    const game = setUp({
      liquidLevels: only(0, { cap: at(2) }),
      saved: { liquidLevels: TWO_PAID },
    });
    await game.run();
    expect(game.count("decant")).toBe(0);
    expect(game.said()).toContain("is at 2 by now, not 0");
  });
});

describe("no reason to click", () => {
  test("is said, and nothing is sent", async () => {
    const none = setUp({ liquidLevels: only(0, {}) });
    await none.run();
    expect(none.state.clicks).toEqual([]);
    expect(none.logs).toHaveLength(1);
    expect(none.logs[0]).toStartWith("info");
    expect(none.logs[0]).toContain("no stored progress");
    expect(none.logs[0]).toContain("the Equinox upgrade takes");
  });

  test("is told from what the Save does not say", async () => {
    const game = setUp({
      liquidLevels: only(0, {}),
      saved: { equinox: undefined },
    });
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.logs[0]).toStartWith("warn");
    expect(game.logs[0]).toContain("does not say the Equinox upgrade");
  });
});

/** By the Save the cap is at least 100, and some of 95 would run over. */
const FULL: Setup = {
  equinox: 0,
  liquidLevels: only(0, { cap: at(90) }),
  liquids: [95, 0, 0, 0],
  caps: [100, 10, 10, 10],
};

describe("liquid that would run over", () => {
  test("goes into Rate, never more than that", async () => {
    const game = setUp({ ...FULL, takes: () => 2 });
    await game.run();
    const clicks = game.count("decant");
    expect(clicks).toBeGreaterThan(0);
    expect(game.count("rate")).toBe(1);
    // What comes in a day is less than 25.
    expect(game.state.liquids[0]).toBeGreaterThan(75);
    expect(game.state.liquids[0]).toBe(95 - 2 * clicks);
    expect(game.logs.at(-1)).toContain("Rate of liquid 1");
    expect(game.said()).not.toMatch(/warn|error/);
  });

  test("is none when the real cap is higher", async () => {
    const game = setUp({ ...FULL, caps: [500, 10, 10, 10] });
    await game.run();
    expect(game.count("decant")).toBe(0);
    expect(game.logs.at(-1)).toContain("nothing would run over");
  });

  test("is left alone when the cap does not read", async () => {
    const game = setUp({ ...FULL, covered: (one) => one === "held" });
    await game.run();
    expect(game.count("decant")).toBe(0);
    expect(game.logs.at(-1)).toContain("does not hold the whole cap");
  });

  test("a lost click is not sent again, and none that landed is told", async () => {
    const all = setUp(FULL);
    await all.run();
    const none = setUp({ ...FULL, loses: (click) => click === "decant" });
    await none.run();
    expect(none.count("decant")).toBe(all.count("decant"));
    expect(none.said()).toContain("does not show that a click landed");
  });

  test("takes only so many clicks a Run", async () => {
    const game = setUp({
      ...FULL,
      liquids: [5000, 0, 0, 0],
      caps: [200, 10, 10, 10],
    });
    await game.run();
    expect(game.count("decant")).toBe(MOST_OVERFLOW_CLICKS);
    expect(game.logs.at(-1)).toContain("more would run over");
  });
});

test("the two halves run apart", async () => {
  const both: Setup = {
    ...FULL,
    liquidLevels: only(0, { cap: at(90, liquidLevelPrice(90)) }),
  };
  const stored = setUp(both);
  await stored.run({}, ["stored"]);
  expect(stored.count("decant")).toBe(1);
  expect(stored.count("rate")).toBe(0);
  const overflow = setUp(both);
  await overflow.run({}, ["overflow"]);
  expect(overflow.count("cap")).toBe(0);
  expect(overflow.count("rate")).toBe(1);
});

test("a stop at any click sends no more, and the next start ends the job", async () => {
  const whole = setUp();
  await whole.run();
  const clicks = whole.state.clicks.length;
  expect(clicks).toBeGreaterThan(5);
  for (let stop = 1; stop <= clicks; stop++) {
    const game = setUp();
    const { click } = game.deps.game;
    let isStopped = false;
    const error = await failure(
      game.run({
        game: {
          ...game.deps.game,
          click: async (...args) => {
            await click(...args);
            isStopped = game.state.clicks.length >= stop;
          },
        },
        wait: async (ms) => {
          if (isStopped) {
            throw new OperationCancelledError();
          }
          await game.deps.wait(ms);
        },
      })
    );
    // The last click closes Alchemy, which the next look sees at once.
    if (error instanceof OperationCancelledError) {
      expect(game.state.clicks.length).toBeLessThanOrEqual(stop + 1);
    } else {
      expect(stop).toBe(clicks);
    }
    game.state.at = "world";
    game.state.picked = null;
    await game.run();
    expect(game.state.liquidLevels[0]!.cap.level).toBe(2);
    expect(game.count("decant")).toBeLessThanOrEqual(1);
  }
});

test("after a Game restart it waits for a Save of the new game", async () => {
  const game = setUp();
  game.memory.forgetGame(NOW);
  await game.run();
  expect(game.state.clicks).toEqual([]);
  expect(game.said()).toContain("the game was started");
});
