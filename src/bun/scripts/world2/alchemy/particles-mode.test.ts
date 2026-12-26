// The `particles` mode on a fake Game that plays by the rules module (#699).

import { describe, expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import { LAAARRRRYYYY } from "../../../../shared/alchemy/bubbles";
import {
  ALCHEMY_DEFAULTS,
  type AlchemySettings,
} from "../../../../shared/alchemy/settings";
import type { AlchemyPriceOff, CountSeen } from "../../../../types/scripts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { createAlchemyMemory } from "./memory";
import { runParticles } from "./particles-mode";
import { answerAlchemy } from "./planning-job";
import { alchemySave, type SavedAccount } from "./testing/alchemy-save";
import {
  createAlchemySim,
  type SimOptions,
  type SimState,
} from "./testing/alchemy-sim";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

// By `flatIndex`: the second page of Power and of Kazam, the first of Quicc.
const POWER = 6;
const QUICC = 37;
const KAZAM = 111;
/** The first Bubble of a page must be found for the page to be there. */
const LEVELS = {
  0: 400,
  5: 400,
  6: 300,
  35: 400,
  37: 300,
  105: 400,
  110: 400,
  111: 300,
};

type Setup = Omit<Partial<SimOptions>, "levels" | "save"> & {
  /** What the Save says, where the game has other numbers. */
  saved?: Partial<SavedAccount>;
  levels?: Record<number, number>;
  settings?: Partial<AlchemySettings>;
};

const goals = (...list: [flatIndex: number, level: number][]) => ({
  goals: list.map(([flatIndex, level]) => ({ flatIndex, level })),
});

const setUp = ({
  saved,
  levels = LEVELS,
  left = 12,
  settings = goals([POWER, 308], [QUICC, 304]),
  ...options
}: Setup = {}) => {
  const account = {
    levels,
    left,
    particles: options.particles,
    liquids: options.liquids,
    builtAt: NOW - MINUTE,
    ...saved,
  };
  const save = alchemySave(account);
  const sim = createAlchemySim({
    save,
    levels,
    left,
    discounts: parseAlchemy(save)!.discounts,
    at: "world",
    ...options,
  });
  const counts: (CountSeen | null)[] = [];
  let off: AlchemyPriceOff[] = [];
  const memory = createAlchemyMemory(
    {
      upgradesLeft: (seen) => counts.push(seen),
      pricesOff: (all) => {
        off = all;
      },
    },
    NOW - 10 * MINUTE
  );
  const run = (more: Partial<typeof sim.deps> = {}) =>
    runParticles(
      {
        ...sim.deps,
        ...more,
        memory,
        plan: async (request) => answerAlchemy(request),
      },
      { ...ALCHEMY_DEFAULTS, ...settings }
    );
  return {
    ...sim,
    memory,
    counts,
    pricesOff: () => off,
    run,
    said: () => sim.logs.join("\n"),
  };
};

const failure = (run: Promise<void>): Promise<Error> =>
  run.then(
    () => new Error("it did not fail"),
    (error: Error) => error
  );
/** "6 x8, 37 x4". */
const boughtIn = ({ bought }: SimState): string => {
  const parts: [number, number][] = [];
  for (const bubble of bought) {
    const last = parts.at(-1);
    if (last?.[0] === bubble) {
      last[1]++;
    } else {
      parts.push([bubble, 1]);
    }
  }
  return parts.map(([bubble, n]) => `${bubble} x${n}`).join(", ");
};
const countOf = ({ clicks }: SimState, click: string): number =>
  clicks.filter((one) => one === click).length;

describe("what it uses", () => {
  test("all of the day's, down the Bubble order, and leaves Alchemy", async () => {
    const game = setUp();
    await game.run();
    expect(boughtIn(game.state)).toBe("6 x8, 37 x4");
    expect(game.state).toMatchObject({ left: 0, at: "world" });
    expect(game.counts.at(-1)?.left).toBe(0);
    expect(game.said()).toContain("used 12 Particle upgrades");
    expect(game.said()).toContain("8 upgrades, level 300 to 308");
    expect(game.said()).not.toMatch(/warn|error/);
    // One for one, and nothing else in a panel.
    expect(countOf(game.state, "particle 6")).toBe(8);
    expect(countOf(game.state, "panel")).toBe(0);
  });

  test("the first alone, then at most 10 before it looks again", async () => {
    const lefts: number[] = [];
    const game = setUp({
      left: 25,
      settings: goals([POWER, 325]),
      covered: (read, { left }) => {
        if (read === "left" && lefts.at(-1) !== left) {
          lefts.push(left);
        }
        return false;
      },
    });
    await game.run();
    expect(lefts).toEqual([25, 24, 14, 4, 0]);
  });

  test("no more than reach the goals, when each gives several levels", async () => {
    const game = setUp({
      // Laaarrrryyyy gives 108% there: 2 levels, now and then 3.
      levels: { ...LEVELS, [LAAARRRRYYYY]: 900 },
      left: 6,
      gives: (nth) => (nth === 2 ? 3 : 2),
      loses: (click, nth) => click === "particle 6" && nth === 3,
    });
    await game.run();
    expect(boughtIn(game.state)).toBe("6 x4, 37 x2");
    expect(game.state).toMatchObject({ left: 0, at: "world" });
    expect(game.said()).toContain("4 upgrades, level 300 to 309");
    expect(game.said()).toContain("2 upgrades, level 300 to 304");
    expect(game.said()).not.toMatch(/warn|error/);
    // The lost one was sent again.
    expect(countOf(game.state, "particle 6")).toBe(5);
  });

  test("what counts as spent is never less than the game took", async () => {
    const game = setUp({
      left: 11,
      settings: goals([POWER, 400]),
      // The lucky ones come early, so the liquid is dearer sooner.
      gives: (nth) => (nth > 1 && nth <= 6 ? 3 : 2),
    });
    await game.run();
    expect(boughtIn(game.state)).toBe("6 x11");
    const { particles, liquids } = game.memory.account(
      game.deps.save.latest()!.save,
      NOW - MINUTE
    )!;
    expect(particles).toBeLessThanOrEqual(game.state.particles);
    for (const [i, liquid] of liquids.entries()) {
      expect(liquid === null || liquid === "locked").toBe(false);
      expect((liquid as { amount: number }).amount).toBeLessThanOrEqual(
        game.state.liquids[i]!
      );
    }
  });

  test("a second start says that none are left, and sends no input", async () => {
    const game = setUp();
    await game.run();
    const before = game.state.clicks.length;
    await game.run();
    expect(game.state.clicks.length).toBe(before);
    expect(game.logs.at(-1)).toBe(
      "info: no Particle upgrade is used: none are left today"
    );
  });

  test("skips stay skipped", async () => {
    const game = setUp({
      settings: {
        ...goals([POWER, 308], [QUICC, 304]),
        skippedBubbles: [POWER],
      },
    });
    await game.run();
    expect(game.state.bought).not.toContain(POWER);
    expect(game.state.left).toBe(0);
  });

  test("what cannot be paid stays, with its reason", async () => {
    const game = setUp({ particles: 1000, liquids: [1e6, 1e6, 1e6, 1e6] });
    await game.run();
    expect(game.state.left).toBeGreaterThan(0);
    expect(game.state.left).toBeLessThan(12);
    expect(game.said()).toMatch(/stays? unused: too few particles/);
  });
});

describe("nothing to do: it says why and sends no input", () => {
  test.each<[string, Partial<SavedAccount>, string]>([
    ["no Boron", { boron: 0 }, "not unlocked"],
    ["Boron unknown", { boron: null }, "whether they are unlocked"],
    ["none left", { left: 0 }, "none are left today"],
    ["the count unknown", { left: null }, "how many are left"],
    ["no particles", { particles: 0 }, "too few particles"],
    ["no liquid", { liquids: [0, 0, 0, 0] }, "too little liquid (liquid 1"],
  ])("%s", async (_, saved, why) => {
    const game = setUp({ saved });
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.said()).toContain(why);
  });

  test("no Save", async () => {
    const game = setUp();
    await game.run({
      save: { latest: () => null, waitForNewer: async () => null },
    });
    expect(game.state.clicks).toEqual([]);
    expect(game.said()).toContain("no Save yet");
  });

  test("a Save from before the app started, and one from before a Game restart", async () => {
    const old = setUp({ saved: { builtAt: NOW - 11 * MINUTE } });
    await old.run();
    expect(old.state.clicks).toEqual([]);
    expect(old.said()).toContain("no Save came from after the app was started");

    const game = setUp();
    game.memory.forgetGame(NOW - 30_000);
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.said()).toContain("after the game was started");
  });

  test("it waits for that Save, and goes on with it", async () => {
    const game = setUp();
    game.memory.forgetGame(NOW - 30_000);
    let latest = game.deps.save.latest()!;
    await game.run({
      save: {
        latest: () => latest,
        waitForNewer: async () => {
          latest = {
            ...latest,
            save: alchemySave({
              levels: LEVELS,
              left: 12,
              builtAt: NOW,
              tags: 0,
              particles: 9e8,
            }),
            lastUpdated: NOW,
            receivedAt: NOW,
          };
          return latest;
        },
      },
    });
    expect(game.state.left).toBe(0);
  });
});

describe("where it starts from", () => {
  test("another tab, and another Bubble's panel over the wanted one", async () => {
    const onTab = setUp({ at: "alchemy", tab: "vials" });
    await onTab.run();
    expect(onTab.state.left).toBe(0);

    // The panel of a Quicc Bubble covers the High-IQ and Kazam arrows.
    const covered = setUp({
      at: "alchemy",
      open: QUICC,
      settings: goals([KAZAM, 312]),
    });
    await covered.run();
    expect(boughtIn(covered.state)).toBe("111 x12");
    expect(countOf(covered.state, "panel")).toBe(0);
  });

  test("a panel that hides its own page: Alchemy is opened anew", async () => {
    const game = setUp({
      at: "alchemy",
      open: 109,
      levels: { ...LEVELS, 109: 5 },
    });
    await game.run();
    expect(game.said()).toContain("open Alchemy anew");
    expect(boughtIn(game.state)).toBe("6 x8, 37 x4");
  });

  test("the game is ahead of the Save: what it shows wins", async () => {
    const game = setUp({ saved: { levels: { ...LEVELS, 6: 290 }, left: 30 } });
    await game.run();
    // The goal of 308 counts from the level read.
    expect(boughtIn(game.state)).toBe("6 x8, 37 x4");
    expect(game.said()).not.toMatch(/warn|error/);
  });
});

describe("input that the game loses or shows late", () => {
  /** The common part, which tries three times by itself. */
  const WAY_IN = ["codex", "quick ref", "alchemy"];

  test("each click of the way and of the first purchase lost once", async () => {
    const game = setUp({
      loses: (click, nth) => nth === 1 && !WAY_IN.includes(click),
    });
    await game.run();
    expect(boughtIn(game.state)).toBe("6 x8, 37 x4");
    expect(game.state.at).toBe("world");
  });

  test("some of a burst lost: the rest is sent, never more", async () => {
    const game = setUp({
      loses: (click, nth) => click === "particle 6" && [3, 4, 7].includes(nth),
    });
    await game.run();
    expect(boughtIn(game.state)).toBe("6 x8, 37 x4");
    expect(countOf(game.state, "particle 6")).toBe(11);
  });

  test.each([900, 2500])("every click %d ms late", async (ms) => {
    const game = setUp({ late: () => ms });
    await game.run();
    expect(boughtIn(game.state)).toBe("6 x8, 37 x4");
    expect(countOf(game.state, "particle 6")).toBe(8);
  });

  test("a purchase that shows only after it was sent again: it plans again", async () => {
    const game = setUp({
      late: (click, nth) => (click === "particle 6" && nth === 1 ? 3700 : 0),
    });
    await game.run();
    expect(game.said()).toContain("8 Particle upgrades went, 7 were sent");
    expect(boughtIn(game.state)).toBe("6 x9, 37 x3");
  });

  test("no purchase lands: three tries, then the Bubble is left out", async () => {
    const game = setUp({ loses: (click) => click === "particle 6" });
    await game.run();
    expect(countOf(game.state, "particle 6")).toBe(3);
    expect(game.said()).toContain("nothing moved after 3 times");
    expect(game.state.bought).not.toContain(POWER);
    expect(game.state.left).toBe(0);
  });
});

describe("what does not fit", () => {
  test("another price: nothing is bought there, both are named", async () => {
    const game = setUp({
      asks: (bubble, particles) =>
        bubble === POWER ? particles * 2 : particles,
    });
    await game.run();
    expect(countOf(game.state, "particle 6")).toBe(0);
    expect(game.state.left).toBe(0);
    const [off, ...others] = game.pricesOff();
    expect(others).toEqual([]);
    expect(off).toMatchObject({
      bubble: POWER,
      shown: "1.77K particles and 19 liquid",
      worked: "885 particles and 19 liquid",
    });
    expect(game.said()).toContain(off!.shown);
    expect(game.said()).toContain(off!.worked);
    // A new start tries it again.
    game.memory.newStart();
    expect(game.pricesOff()).toEqual([]);
  });

  test("a level lower than the Save's: nothing is bought there", async () => {
    const game = setUp({ saved: { levels: { ...LEVELS, 6: 301 } } });
    await game.run();
    expect(countOf(game.state, "particle 6")).toBe(0);
    expect(game.said()).toContain("its level reads 300, less than the 301");
  });

  test("the game holds less than was thought: no click on a grey button", async () => {
    const game = setUp({ particles: 700, saved: { particles: 1e6 } });
    await game.run();
    expect(countOf(game.state, "particle 6")).toBe(0);
    expect(game.said()).toContain("the game says it cannot be paid");
    expect(game.state.bought.length).toBeGreaterThan(0);
    expect(game.said()).toContain("too few particles");
  });

  test("the reset comes in between: it plans again with the new number", async () => {
    let isReset = false;
    const game = setUp({
      onClick: (click, state) => {
        if (click === "particle 6" && state.left === 8 && !isReset) {
          isReset = true;
          state.left = 20;
        }
      },
    });
    await game.run();
    expect(isReset).toBe(true);
    expect(game.said()).toContain("more Particle upgrades left than before");
    expect(game.state.left).toBe(0);
  });

  test("upgrades that go without the level rising end it", async () => {
    const game = setUp({
      onClick: (click, state) => {
        if (click === "particle 6") {
          state.levels[POWER]!--;
        }
      },
    });
    const error = await failure(game.run());
    expect(error.message).toContain("did not rise by it");
    expect(countOf(game.state, "particle 6")).toBe(1);
    expect(game.state.at).toBe("world");
  });
});

describe("what cannot be read", () => {
  test.each([
    ["level", "its level does not read"],
    ["left", "the number of Particle upgrades left does not read"],
    ["price", "the price does not read"],
    ["button", "the Particle button does not read"],
  ])("%s, on one Bubble: it is left out", async (what, why) => {
    const game = setUp({
      covered: (read, { open }) => read === what && open === POWER,
    });
    await game.run();
    expect(countOf(game.state, "particle 6")).toBe(0);
    expect(game.said()).toContain(why);
    expect(game.state.left).toBe(0);
  });

  test("covered for a moment: it waits", async () => {
    let looks = 0;
    const game = setUp({ covered: (read) => read === "level" && looks++ < 20 });
    await game.run();
    expect(game.said()).not.toMatch(/warn|error/);
    expect(boughtIn(game.state)).toBe("6 x8, 37 x4");
  });

  test("two Bubbles in a row: it ends and closes Alchemy", async () => {
    const game = setUp({ covered: (read) => read === "level" });
    const error = await failure(game.run());
    expect(error.message).toContain("2 Bubbles in a row");
    expect(game.state).toMatchObject({ at: "world", bought: [] });
  });

  test("a panel that does not open, and one that is another's", async () => {
    const shut = setUp({ loses: (click) => click === "bubble 6" });
    await shut.run();
    expect(countOf(shut.state, "bubble 6")).toBe(3);
    expect(shut.state.bought).not.toContain(POWER);

    const other = setUp({
      onClick: (click, state) => {
        if (click === "bubble 6") {
          // The game takes it for another one of the page.
          state.open = state.open === POWER ? null : 5;
          state.levels[5] = 400;
        }
      },
      loses: (click) => click === "bubble 6",
    });
    await other.run();
    expect(other.said()).toContain("the panel of Bubble 5");
    expect(other.state.bought).not.toContain(5);
  });

  test("the tab, halfway: it ends", async () => {
    const game = setUp({
      covered: (read, { bought, at }) =>
        read === "tab" && at === "alchemy" && bought.length === 1,
    });
    const error = await failure(game.run());
    expect(error.message).toContain("the Brewing tab does not read");
    expect(game.state.bought).toEqual([POWER]);
  });
});

describe("a Run that ends early", () => {
  const CLICKS = 24;

  test("stopped after any click: no more input, and the next start uses the rest", async () => {
    let stopped = 0;
    for (let after = 1; after <= CLICKS; after++) {
      const game = setUp();
      const { click } = game.deps.game;
      let sent = 0;
      const error = await failure(
        game.run({
          game: {
            ...game.deps.game,
            click: async (...args) => {
              if (sent === after) {
                throw new OperationCancelledError();
              }
              sent++;
              await click(...args);
            },
          },
        })
      );
      if (error instanceof OperationCancelledError) {
        stopped++;
        expect(game.state.clicks.length).toBe(after);
      }
      await game.run();
      expect(game.state.left).toBe(0);
      expect(boughtIn(game.state)).toBe("6 x8, 37 x4");
      expect(game.said()).not.toContain("error");
    }
    expect(stopped).toBeGreaterThan(15);
  });

  test("Frozen Frames: no more input than it takes to tell", async () => {
    const game = setUp({ isFrozen: ({ bought }) => bought.length > 0 });
    const error = await failure(game.run());
    expect(error.name).toBe("FrozenFrames");
    expect(game.state.at).toBe("alchemy");
    // The clicks between two looks count as one input.
    expect(game.state.bought.length).toBeLessThanOrEqual(12);
  });
});
