// The `cauldrons` mode on a fake Game that answers clicks as the game's code
// does (#705). A new Bubble past the last one must never be made: that is
// looked at on every way through.

import { describe, expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import { BUBBLES_IN_CAULDRON } from "../../../../shared/alchemy/bubbles";
import { barOf, HIGHEST_BOOST } from "../../../../shared/alchemy/cauldron-jobs";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { MOST_BARS, runCauldrons } from "./cauldrons-mode";
import { createAlchemyMemory } from "./memory";
import { answerAlchemy } from "./planning-job";
import {
  alchemySave,
  type SavedAccount,
  type SimCauldron,
} from "./testing/alchemy-save";
import { createAlchemySim, type SimOptions } from "./testing/alchemy-sim";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

/** One with so many Bubbles found, bars and all Boosts at one level. */
type Kettle = { found: number; bars?: number; boosts?: number };
/** Boosts cost too much there, so it goes for a new Bubble. */
const SEEKS: Kettle = { found: 10, bars: 2, boosts: 100 };
const allFound = (cauldron: number): number => BUBBLES_IN_CAULDRON[cauldron]!;

const cauldronsOf = (kettles: Kettle[]): SimCauldron[] =>
  Array.from({ length: 4 }, (_, i) => {
    const { found, bars = 0, boosts = 0 } = kettles[i] ?? { found: 1 };
    const boost = () => ({ level: boosts, progress: 0 });
    return {
      progress: (bars + 0.5) * barOf(found),
      speed: boost(),
      luck: boost(),
      cost: boost(),
      extra: boost(),
    };
  });
const levelsOf = (kettles: Kettle[]): Record<number, number> =>
  Object.fromEntries(
    Array.from({ length: 4 }, (_, i) => kettles[i] ?? { found: 1 }).flatMap(
      ({ found }, i) =>
        Array.from({ length: found }, (_, place) => [35 * i + place, 1])
    )
  );

type Setup = Omit<Partial<SimOptions>, "levels" | "save" | "cauldrons"> & {
  kettles?: Kettle[];
  /** What the Save says, where the game shows something else. */
  savedKettles?: Kettle[];
  saved?: Partial<SavedAccount>;
};

const setUp = ({
  kettles = [SEEKS],
  savedKettles = kettles,
  saved,
  ...options
}: Setup = {}) => {
  const save = alchemySave({
    levels: levelsOf(savedKettles),
    cauldrons: cauldronsOf(savedKettles),
    posts: ["none", "none"],
    boron: 0,
    builtAt: NOW - MINUTE,
    ...saved,
  });
  const sim = createAlchemySim({
    save,
    levels: levelsOf(kettles),
    cauldrons: cauldronsOf(kettles),
    posts: ["none", "none"],
    left: 0,
    discounts: parseAlchemy(save)!.discounts,
    at: "world",
    ...options,
  });
  const memory = createAlchemyMemory(undefined, NOW - 10 * MINUTE);
  const run = (more: Partial<typeof sim.deps> = {}) =>
    runCauldrons({
      ...sim.deps,
      ...more,
      memory,
      plan: async (request) => answerAlchemy(request),
    });
  return {
    ...sim,
    memory,
    run,
    said: () => sim.logs.join("\n"),
    brews: () => sim.state.clicks.filter((one) => one === "brew").length,
    found: (cauldron: number) =>
      sim.state.levels
        .slice(35 * cauldron, 35 * (cauldron + 1))
        .filter((level) => level > 0).length,
  };
};

const failure = (run: Promise<void>): Promise<Error> =>
  run.then(
    () => new Error("it did not fail"),
    (error: Error) => error
  );

describe("full bars", () => {
  test("go into new Bubbles, and one that finds none is normal", async () => {
    const game = setUp({ finds: (nth) => nth === 2 });
    await game.run();
    expect(game.state.spentBars).toEqual(["0 newBubble", "0 newBubble"]);
    expect(game.brews()).toBe(2);
    expect(game.found(0)).toBe(11);
    expect(game.state.at).toBe("world");
    expect(game.said()).not.toMatch(/warn|error/);
    expect(game.logs.at(-1)).toContain(
      "spent 2 bars (Power 2 bars: 1 new Bubble)"
    );
    // The Save still shows the bars.
    await game.run();
    expect(game.brews()).toBe(2);
  });

  test("go into the cheapest Boost, planned anew after each", async () => {
    const game = setUp({
      kettles: [{ found: allFound(0), bars: 2, boosts: 10 }],
    });
    await game.run();
    expect(game.state.spentBars).toHaveLength(2);
    expect(game.state.spentBars[0]).toBe("0 speed");
    expect(game.state.cauldrons[0]!.speed.level).toBeGreaterThan(10);
    expect(game.found(0)).toBe(allFound(0));
    expect(game.logs.at(-1)).toContain("Boost Speed 10 to");
  });

  test("of every cauldron, each opened beside BREW, with no character moved", async () => {
    const game = setUp({ kettles: [SEEKS, SEEKS, SEEKS, SEEKS] });
    await game.run();
    expect(game.state.spentBars).toHaveLength(8);
    expect(game.state.clicks.filter((one) => /^character/.test(one))).toEqual(
      []
    );
    expect(game.state.clicks).not.toContain("place");
    expect(game.state.clicks).not.toContain("other");
    expect(game.state.posts).toEqual(["none", "none"]);
  });

  test("end after so many in one Run", async () => {
    const game = setUp({ kettles: [{ ...SEEKS, bars: MOST_BARS + 5 }] });
    await game.run();
    expect(game.state.spentBars).toHaveLength(MOST_BARS);
    expect(game.logs.at(-1)).toContain("more are full");
  });
});

describe("no input, and why", () => {
  const everywhere = (kettle: (cauldron: number) => Kettle) =>
    [0, 1, 2, 3].map(kettle);
  test.each<[string, Setup, string]>([
    ["no full bar", { kettles: [{ ...SEEKS, bars: 0 }] }, "no cauldron has a"],
    [
      "all done",
      {
        kettles: everywhere((i) => ({
          found: allFound(i),
          bars: 3,
          boosts: HIGHEST_BOOST,
        })),
      },
      "every Bubble is found, and every Boost is at 170",
    ],
  ])("%s", async (_, setup, why) => {
    const game = setUp(setup);
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.logs).toHaveLength(1);
    expect(game.logs[0]).toContain(why);
  });
});

describe("where the Save is older than the game", () => {
  test("no new Bubble is sought once all are found", async () => {
    const game = setUp({
      kettles: [{ found: allFound(0), bars: 1, boosts: 100 }],
      savedKettles: [{ found: allFound(0) - 1, bars: 3, boosts: 100 }],
      finds: () => true,
    });
    await game.run();
    expect(game.state.spentBars).not.toContain("0 newBubble");
    expect(game.state.spentBars).toHaveLength(1);
    expect(game.found(0)).toBe(allFound(0));
  });

  test("the last find of a Run ends the search too", async () => {
    const game = setUp({
      kettles: [{ found: allFound(0) - 1, bars: 6, boosts: HIGHEST_BOOST }],
      finds: () => true,
    });
    await game.run();
    expect(game.state.spentBars).toEqual(["0 newBubble"]);
    expect(game.found(0)).toBe(allFound(0));
  });

  test("bars that are gone are not clicked for", async () => {
    const game = setUp({
      kettles: [{ ...SEEKS, bars: 0 }],
      savedKettles: [SEEKS],
    });
    await game.run();
    expect(game.brews()).toBe(0);
    expect(game.logs.at(-1)).toContain("spent 0 bars: no cauldron has a");
  });

  test("a Boost at its highest level by now is left", async () => {
    const game = setUp({
      kettles: [{ found: allFound(0), bars: 1, boosts: HIGHEST_BOOST }],
      savedKettles: [{ found: allFound(0), bars: 1, boosts: 169 }],
    });
    await game.run();
    expect(game.brews()).toBe(0);
  });
});

describe("input that does not land", () => {
  test("a lost BREW is sent again, three times at the most", async () => {
    const once = setUp({
      loses: (click, nth) => click === "brew" && nth === 1,
    });
    await once.run();
    expect(once.state.spentBars).toHaveLength(2);
    expect(once.brews()).toBe(3);
    const always = setUp({ loses: (click) => click === "brew" });
    await always.run();
    expect(always.brews()).toBe(3);
    expect(always.said()).toContain("no bar was spent after 3 clicks");
    expect(always.logs.at(-1)).toContain("spent 0 bars: 1 cauldron left out");
  });

  test("a late BREW is counted once, and never sought past the last Bubble", async () => {
    const game = setUp({
      kettles: [{ found: allFound(0) - 1, bars: 6, boosts: HIGHEST_BOOST }],
      finds: () => true,
      late: (click) => (click === "brew" ? 3600 : 0),
    });
    await game.run();
    expect(game.brews()).toBe(1);
    expect(game.found(0)).toBe(allFound(0));
    expect(game.logs.at(-1)).toContain("1 new Bubble");
  });

  test.each(["side boost", "boost speed"])(
    "without %s nothing is brewed",
    async (lost) => {
      const game = setUp({
        kettles: [{ found: allFound(0), bars: 1, boosts: 10 }],
        loses: (click) => click === lost,
      });
      await game.run();
      expect(game.brews()).toBe(0);
      expect(game.said()).toContain("cannot be picked");
    }
  );

  test.each([
    "cauldron",
    "side",
    "bars",
    "bar size",
    "boost level",
    "boost progress",
  ])("nothing more is brewed while the read of the %s is covered", async (read) => {
    const kettle = { found: allFound(0), bars: 2, boosts: 10 };
    const game = setUp({
      kettles: [kettle],
      covered: (one) => one === read,
    });
    await game.run().catch(() => {});
    // What is stored in a Boost is read after the click only.
    expect(game.brews()).toBe(read === "boost progress" ? 1 : 0);
    expect(game.said()).toContain("cauldron out: ");
    expect(game.state.at).toBe("world");
  });
});

test("a stop at any click sends no more, and the next start ends the job", async () => {
  const setup: Setup = { finds: (nth) => nth === 1 };
  const whole = setUp(setup);
  await whole.run();
  const clicks = whole.state.clicks.length;
  const bars = whole.state.spentBars.length;
  for (let stop = 1; stop <= clicks; stop++) {
    const game = setUp(setup);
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
    if (error instanceof OperationCancelledError) {
      expect(game.state.clicks.length).toBeLessThanOrEqual(stop + 1);
    } else {
      expect(stop).toBe(clicks);
    }
    game.state.at = "world";
    game.state.picked = null;
    await game.run();
    expect(game.found(0)).toBe(11);
    expect(game.state.spentBars).toHaveLength(bars);
  }
});

test("after a Game restart it waits for a Save of the new game", async () => {
  const game = setUp();
  game.memory.forgetGame(NOW);
  await game.run();
  expect(game.state.clicks).toEqual([]);
  expect(game.said()).toContain("the game was started");
});
