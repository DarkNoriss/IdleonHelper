// The `bubbles` mode on a fake Game that plays by the rules module (#700).

import { describe, expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import { bubbleAt } from "../../../../shared/alchemy/bubbles";
import {
  liquidCosts,
  materialCostRange,
  tagsPrice,
} from "../../../../shared/alchemy/formulas";
import {
  ALCHEMY_DEFAULTS,
  type AlchemySettings,
} from "../../../../shared/alchemy/settings";
import type { AlchemyPriceOff } from "../../../../types/scripts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { runBubbles } from "./bubbles-mode";
import { createAlchemyMemory } from "./memory";
import { answerAlchemy } from "./planning-job";
import { alchemySave, type SavedAccount } from "./testing/alchemy-save";
import {
  createAlchemySim,
  type SimOptions,
  type SimState,
} from "./testing/alchemy-sim";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

/** By `flatIndex`: Quicc's second Bubble and High-IQ's second. */
const QUICC = 36;
const HIGH_IQ = 71;
/** Grind Time, which takes liquids only. */
const GRIND_TIME = 113;
const LEVELS = { 0: 400, 35: 400, 36: 40, 70: 400, 71: 30, 105: 400 };
/** The first set of tags of a day. */
const SET = tagsPrice(8, 0);

const itemOf = (flatIndex: number): string => bubbleAt(flatIndex)!.material!.item;

/** With no other discount than the tags. */
const priceAt90 = (flatIndex: number, level: number): number =>
  materialCostRange(bubbleAt(flatIndex)!, level, {
    ...parseAlchemy(alchemySave({ levels: LEVELS, builtAt: NOW }))!.discounts,
    tags: 8,
  }).most;

const goals = (...list: [flatIndex: number, level: number][]) => ({
  goals: list.map(([flatIndex, level]) => ({ flatIndex, level })),
});
/** Only the Bubbles of the goals, each up to its goal: past it, they are high
 *  enough. */
const only = (...list: [flatIndex: number, level: number][]) => ({
  ...goals(...list),
  stopAt: 1,
  skippedBubbles: Array.from({ length: 140 }, (_, i) => i).filter(
    (i) => !list.some(([flatIndex]) => flatIndex === i)
  ),
});

type Setup = Omit<Partial<SimOptions>, "levels" | "save"> & {
  /** What the Save says, where the game has other numbers. */
  saved?: Partial<SavedAccount>;
  levels?: Record<number, number>;
  tags?: number;
  settings?: Partial<AlchemySettings>;
};

const setUp = ({
  saved,
  levels = LEVELS,
  tags = 0,
  tagsBought = 0,
  storage = { [itemOf(QUICC)]: 5e6, [itemOf(HIGH_IQ)]: 5e6 },
  settings = only([QUICC, 41]),
  ...options
}: Setup = {}) => {
  const account = {
    levels,
    liquids: options.liquids,
    tags,
    tagsBought,
    storage,
    boron: 0,
    builtAt: NOW - MINUTE,
  };
  const { discounts } = parseAlchemy(alchemySave(account))!;
  const sim = createAlchemySim({
    save: alchemySave({ ...account, ...saved }),
    levels,
    left: 0,
    tagsBought,
    storage,
    discounts,
    at: "world",
    ...options,
  });
  let off: AlchemyPriceOff[] = [];
  const memory = createAlchemyMemory(
    {
      upgradesLeft: () => {},
      pricesOff: (all) => {
        off = all;
      },
    },
    NOW - 10 * MINUTE
  );
  const run = (more: Partial<typeof sim.deps> = {}) =>
    runBubbles(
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
const upgradedIn = ({ upgraded }: SimState): number[] =>
  upgraded.map(({ bubble }) => bubble);
const countOf = ({ clicks }: SimState, click: string): number =>
  clicks.filter((one) => one === click).length;
/** Nothing that takes anything was clicked. */
const boughtNothing = (state: SimState): boolean =>
  !state.clicks.some((one) => /^(purchase|upgrade|particle|panel)/.test(one));

describe("what it buys", () => {
  test("a full set of tags, then the one upgrade, and leaves Alchemy", async () => {
    const game = setUp();
    await game.run();
    expect(game.state.upgraded).toEqual([{ bubble: QUICC, paid: priceAt90(QUICC, 40), tags: 8 }]);
    expect(countOf(game.state, "purchase")).toBe(8);
    expect(game.state).toMatchObject({ at: "world", tags: 0, tagsBought: 8 });
    const own = liquidCosts(bubbleAt(QUICC)!, 40)[0]!.amount;
    expect(game.state.liquids).toEqual([1e6 - own, 1e6 - SET, 1e6 - SET, 1e6]);
    expect(game.said()).toContain("bought 1 normal upgrade and 8 Bargain Tags");
    expect(game.said()).toContain("1 upgrade, level 40 to 41");
    expect(game.said()).not.toMatch(/warn|error/);
    expect(countOf(game.state, "panel")).toBe(0);
  });

  test("tags for each upgrade anew, down the Bubble order", async () => {
    const game = setUp({ settings: only([QUICC, 42], [HIGH_IQ, 31]) });
    await game.run();
    expect(upgradedIn(game.state)).toEqual([QUICC, QUICC, HIGH_IQ]);
    expect(game.state.upgraded.every(({ tags }) => tags === 8)).toBe(true);
    expect(game.state.tagsBought).toBe(24);
  });

  test("tags that are held count: only what misses is bought", async () => {
    const some = setUp({ tags: 5, tagsBought: 5 });
    await some.run();
    expect(countOf(some.state, "purchase")).toBe(3);
    expect(upgradedIn(some.state)).toEqual([QUICC]);

    const all = setUp({ tags: 8, tagsBought: 8 });
    await all.run();
    expect(countOf(all.state, "purchase")).toBe(0);
    expect(upgradedIn(all.state)).toEqual([QUICC]);
  });

  test("a Bubble that tags lower nothing for: none are bought", async () => {
    const game = setUp({
      levels: { ...LEVELS, 110: 1, [GRIND_TIME]: 20 },
      settings: only([GRIND_TIME, 21]),
    });
    await game.run();
    expect(upgradedIn(game.state)).toEqual([GRIND_TIME]);
    expect(countOf(game.state, "purchase")).toBe(0);
  });

  test("a second start with nothing left to do sends no input", async () => {
    const game = setUp();
    await game.run();
    const before = game.state.clicks.length;
    await game.run();
    expect(game.state.clicks.length).toBe(before);
    expect(game.logs.at(-1)).toContain("no normal upgrade is bought");
  });
});

describe("nothing to do: it says why and sends no input", () => {
  test.each<[string, Setup, string]>([
    [
      "liquid 3 not open",
      { saved: { liquids: [1e6, 1e6, -1, -1] } },
      "liquid 3 is not open yet",
    ],
    [
      "too little liquid for the tags",
      { liquids: [1e6, 5, 5, 0] },
      "liquids 2 and 3 are kept",
    ],
    [
      "too little material",
      { storage: { [itemOf(QUICC)]: 1 } },
      "too little of the material",
    ],
    [
      "over the share of what is held",
      { storage: { [itemOf(QUICC)]: 5 * priceAt90(QUICC, 40) } },
      "too much of what is held",
    ],
    [
      "the amount kept",
      {
        settings: { ...only([QUICC, 41]), keep: { [itemOf(QUICC)]: 5e6 } },
      },
      "too little of the material",
    ],
    [
      "its own liquid",
      { liquids: [0, 1e6, 1e6, 1e6] },
      "too little liquid",
    ],
    [
      "100M and more",
      { levels: { ...LEVELS, [QUICC]: 900 }, settings: only([QUICC, 901]) },
      "100M or more even at 90% off",
    ],
    ["every Bubble skipped", { settings: only() }, "no Bubble is in the order"],
  ])("%s", async (_, setup, why) => {
    const game = setUp(setup);
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.said()).toContain(why);
  });

  test("no Save, and one from before the app started", async () => {
    const none = setUp();
    await none.run({
      save: { latest: () => null, waitForNewer: async () => null },
    });
    expect(none.state.clicks).toEqual([]);
    expect(none.said()).toContain("no Save yet");

    const old = setUp({ saved: { builtAt: NOW - 11 * MINUTE } });
    await old.run();
    expect(old.state.clicks).toEqual([]);
    expect(old.said()).toContain("no Save came from after the app was started");
  });

  test("what the day's Particle upgrades still want of liquid 2 and 3 stays", async () => {
    // Bow Jack takes liquid 2, and is dear enough for particles.
    const BOW_JACK = 45;
    const setup = {
      levels: { ...LEVELS, 40: 400, [BOW_JACK]: 900 },
      settings: {
        ...only([BOW_JACK, 1000], [QUICC, 41]),
      },
      left: 5,
    };
    const short = setUp({
      ...setup,
      liquids: [1e6, 1000, 1000, 1000],
      saved: { boron: 5, left: 5 },
    });
    await short.run();
    expect(short.state.clicks).toEqual([]);
    expect(short.said()).toContain("liquids 2 and 3 are kept");
    const enough = setUp({ ...setup, saved: { boron: 5, left: 5 } });
    await enough.run();
    expect(upgradedIn(enough.state)).toEqual([QUICC]);
    expect(enough.state.bought).toEqual([]);
  });
});

describe("where the game is not as the Save says", () => {
  test("ahead of it: what the game shows wins", async () => {
    const game = setUp({
      settings: only([QUICC, 41]),
      saved: { levels: { ...LEVELS, [QUICC]: 38 } },
    });
    await game.run();
    expect(upgradedIn(game.state)).toEqual([QUICC]);
    expect(game.said()).not.toMatch(/warn|error/);
  });

  test("tags held and bought that the Save does not know", async () => {
    const game = setUp({
      tags: 3,
      tagsBought: 11,
      saved: { tags: 0, tagsBought: 0 },
    });
    await game.run();
    expect(countOf(game.state, "purchase")).toBe(5);
    expect(upgradedIn(game.state)).toEqual([QUICC]);
    expect(game.said()).not.toMatch(/warn|error/);
  });

  test("less material held: planned again, and nothing is bought", async () => {
    const game = setUp({
      storage: { [itemOf(QUICC)]: 10 },
      saved: { storage: { [itemOf(QUICC)]: 5e6 } },
    });
    await game.run();
    expect(boughtNothing(game.state)).toBe(true);
    expect(game.said()).toContain("too little of the material");
  });

  test("less liquid 2 held: planned again, and nothing is bought", async () => {
    const game = setUp({
      liquids: [1e6, 9, 1e6, 1e6],
      saved: { liquids: [1e6, 1e6, 1e6, 1e6] },
    });
    await game.run();
    expect(boughtNothing(game.state)).toBe(true);
    expect(game.said()).toContain("liquids 2 and 3 are kept");
  });

  test("another price: no tag is bought, and both prices are named", async () => {
    const game = setUp({
      settings: only([QUICC, 41], [HIGH_IQ, 31]),
      asksMaterial: (bubble, amount) =>
        bubble === QUICC ? amount * 2 : amount,
    });
    await game.run();
    expect(countOf(game.state, `upgrade ${QUICC}`)).toBe(0);
    expect(upgradedIn(game.state)).toEqual([HIGH_IQ]);
    expect(game.state.tagsBought).toBe(8);
    const [off, ...others] = game.pricesOff();
    expect(others).toEqual([]);
    expect(off!.bubble).toBe(QUICC);
    expect(game.said()).toContain(off!.shown);
    expect(game.said()).toContain(off!.worked);
  });

  test("another price only at 90% off: nothing is bought and the tags stay", async () => {
    const game = setUp({
      asksMaterial: (_, amount, tags) => (tags === 8 ? amount * 3 : amount),
    });
    await game.run();
    expect(game.state).toMatchObject({ upgraded: [], tags: 8 });
    expect(game.pricesOff()).toHaveLength(1);
  });

  test("a price of a tag that is not one: none is bought", async () => {
    const game = setUp({ asksForTag: () => 9 });
    const error = await failure(game.run());
    expect(error.message).toContain("asks 9 for a Bargain Tag");
    expect(boughtNothing(game.state)).toBe(true);
    expect(game.state.at).toBe("world");
  });

  test("no room for what is bought", async () => {
    const game = setUp({ hasNoRoom: true });
    const error = await failure(game.run());
    expect(error.message).toContain("no room");
    expect(boughtNothing(game.state)).toBe(true);
  });

  test("a level that rises and tags that stay end it", async () => {
    const game = setUp({
      settings: only([QUICC, 45]),
      onClick: (click, state) => {
        if (click === "tab liquid" && state.upgraded.length > 0) {
          state.tags = 8;
        }
      },
    });
    const error = await failure(game.run());
    expect(error.message).toContain("8 Bargain Tags stayed");
    expect(upgradedIn(game.state)).toEqual([QUICC]);
  });
});

describe("input that the game loses or shows late", () => {
  /** The common part, which tries three times by itself. */
  const WAY_IN = ["codex", "quick ref", "alchemy"];

  test("each click lost once", async () => {
    const game = setUp({
      loses: (click, nth) => nth === 1 && !WAY_IN.includes(click),
    });
    await game.run();
    expect(upgradedIn(game.state)).toEqual([QUICC]);
    expect(game.state).toMatchObject({ at: "world", tagsBought: 8 });
    expect(countOf(game.state, "purchase")).toBe(9);
    expect(countOf(game.state, `upgrade ${QUICC}`)).toBe(2);
  });

  test.each([900, 2500])("every click %d ms late", async (ms) => {
    const game = setUp({ late: () => ms });
    await game.run();
    expect(upgradedIn(game.state)).toEqual([QUICC]);
    expect(game.state.tagsBought).toBe(8);
    expect(countOf(game.state, "purchase")).toBe(8);
  });

  test("an upgrade later than it is waited for: never a second one", async () => {
    // The clicks after it wait behind it, as the game takes them in order.
    let stallsUntil = 0;
    const game = setUp({
      settings: only([QUICC, 42]),
      late: (click, nth) => {
        if (click === `upgrade ${QUICC}` && nth === 1) {
          stallsUntil = game.now() + 4500;
        }
        return Math.max(0, stallsUntil - game.now());
      },
    });
    await game.run();
    expect(game.state.upgraded.map(({ tags }) => tags)).toEqual([8, 8]);
    expect(countOf(game.state, `upgrade ${QUICC}`)).toBe(2);
    expect(game.said()).toContain("2 upgrades, level 40 to 42");
  });

  test("a tag that comes after it was clicked again", async () => {
    const game = setUp({
      late: (click, nth) => (click === "purchase" && nth === 2 ? 3600 : 0),
    });
    await game.run();
    expect(upgradedIn(game.state)).toEqual([QUICC]);
    expect(game.state.tagsBought).toBe(8);

    const last = setUp({
      late: (click, nth) => (click === "purchase" && nth === 8 ? 3520 : 0),
    });
    await last.run();
    expect(upgradedIn(last.state)).toEqual([QUICC]);
    expect(last.state.tagsBought).toBe(9);
    expect(last.said()).toContain("9 Bargain Tags");
  });

  test("no upgrade lands: three tries, then it is left out with the tags", async () => {
    const game = setUp({ loses: (click) => click === `upgrade ${QUICC}` });
    await game.run();
    expect(countOf(game.state, `upgrade ${QUICC}`)).toBe(3);
    expect(game.said()).toContain("nothing was bought after 3 clicks");
    expect(game.state).toMatchObject({ tags: 8, tagsBought: 8, at: "world" });
  });

  test("no tag lands: three tries, then it ends", async () => {
    const game = setUp({ loses: (click) => click === "purchase" });
    const error = await failure(game.run());
    expect(error.message).toContain("no Bargain Tag was bought after 3 clicks");
    expect(countOf(game.state, "purchase")).toBe(3);
    expect(game.state.at).toBe("world");
  });
});

describe("what cannot be read", () => {
  test.each([
    ["level", "its level does not read"],
    ["price", "the price does not read"],
    ["button", "UPGRADE does not read"],
  ])("%s, on one Bubble: it is left out", async (what, why) => {
    const game = setUp({
      settings: only([QUICC, 41], [HIGH_IQ, 31]),
      covered: (read, { open }) => read === what && open === QUICC,
    });
    await game.run();
    expect(countOf(game.state, `upgrade ${QUICC}`)).toBe(0);
    expect(game.said()).toContain(why);
    expect(upgradedIn(game.state)).toEqual([HIGH_IQ]);
  });

  test.each([
    ["percent", "what the Bargain Tags take off does not read"],
    ["tag price", "the price of a Bargain Tag does not read"],
    ["purchase", "PURCHASE does not read"],
    ["shelf", "turn to the second shelf"],
  ])("%s, in the shop: it ends with nothing bought", async (what, why) => {
    const game = setUp({ covered: (read) => read === what });
    const error = await failure(game.run());
    expect(error.message).toContain(why);
    expect(boughtNothing(game.state)).toBe(true);
    expect(game.state.at).toBe("world");
  });

  test("the panel of another Bubble: nothing is bought there", async () => {
    const game = setUp({
      onClick: (click, state) => {
        if (click === `bubble ${QUICC}`) {
          state.open = state.open === 35 ? null : 35;
        }
      },
      loses: (click) => click === `bubble ${QUICC}`,
    });
    await game.run();
    expect(boughtNothing(game.state)).toBe(true);
    expect(game.said()).toContain("the panel of Bubble 35");
  });
});

describe("a Run that ends early", () => {
  test("stopped after any click: no more input, and the next start does the rest", async () => {
    let stopped = 0;
    const whole = setUp();
    await whole.run();
    for (let after = 1; after < whole.state.clicks.length; after++) {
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
      expect(error).toBeInstanceOf(OperationCancelledError);
      stopped++;
      expect(game.state.clicks.length).toBe(after);
      await game.run();
      expect(upgradedIn(game.state)).toEqual([QUICC]);
      expect(game.state.tagsBought).toBe(8);
      expect(game.said()).not.toContain("error");
    }
    expect(stopped).toBeGreaterThan(15);
  });

  test("Frozen Frames: no more input than it takes to tell", async () => {
    const game = setUp({ isFrozen: ({ tagsBought }) => tagsBought > 0 });
    const error = await failure(game.run());
    expect(error.name).toBe("FrozenFrames");
    expect(game.state).toMatchObject({ at: "alchemy", upgraded: [] });
    // The fake Game goes on behind its frozen Frames.
    expect(game.state.tagsBought).toBeLessThan(6);
  });
});
