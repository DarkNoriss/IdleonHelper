// The `liquids` mode on a fake Game that answers clicks as the game's code does
// (#702).

import { describe, expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import { liquidLevelPrice } from "../../../../shared/alchemy/liquid-jobs";
import {
  ALCHEMY_DEFAULTS,
  type AlchemySettings,
} from "../../../../shared/alchemy/settings";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import {
  type LiquidsHalf,
  MOST_OVERFLOW_CLICKS,
  runLiquids,
} from "./liquids-mode";
import { createAlchemyMemory } from "./memory";
import { LIQUID_PANELS, liquidBoxPoint } from "./panels";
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

/** The same of its Rate. */
const PAID_TWICE = only(0, {
  cap: { ...TWO_PAID[0]!.cap },
  rate: { ...TWO_PAID[0]!.cap },
});

/** Where a look at the panel of a liquid begins. */
const TITLE = { x: LIQUID_PANELS[0]!.x + 171, y: LIQUID_PANELS[0]!.y + 22 };

type Setup = Omit<Partial<SimOptions>, "levels" | "save"> & {
  /** What the Save says, where the game shows something else. */
  saved?: Partial<SavedAccount>;
  equinox?: number;
  settings?: Partial<AlchemySettings>;
};

const setUp = ({
  saved,
  liquidLevels = TWO_PAID,
  liquids = [50, 50, 50, 50],
  equinox = 6,
  settings,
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
    halves?: readonly LiquidsHalf[],
    mostClicks?: number
  ) =>
    runLiquids(
      {
        ...sim.deps,
        ...more,
        memory,
        plan: async (request) => answerAlchemy(request),
      },
      { ...ALCHEMY_DEFAULTS, poursOverflow: true, ...settings },
      halves,
      mostClicks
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

  test("a click on the liquid or the box that is lost once is sent again", async () => {
    for (const lost of ["liquid 0", "cap"]) {
      const game = setUp({ loses: (click, n) => click === lost && n === 1 });
      await game.run();
      expect(game.count("decant")).toBe(1);
      expect(game.state.liquidLevels[0]!.cap.level).toBe(2);
      // Left and opened anew: one more to pick it there.
      expect(game.count(lost)).toBe(3);
      expect(game.state.poured).toEqual(["decant"]);
    }
  });

  test("a box click that shows late does not drop the box under DECANT", async () => {
    const game = setUp({
      keepsOrder: true,
      late: (click, n) => (click === "cap" ? ([3900, 1000][n - 1] ?? 0) : 0),
    });
    await game.run();
    expect(game.count("decant")).toBe(1);
    expect(game.state.liquidLevels[0]!.cap.level).toBe(2);
    const { clicks } = game.state;
    expect(
      clicks.slice(clicks.indexOf("cap"), clicks.indexOf("decant"))
    ).toEqual(["cap", "cap", "tab brewing", "tab liquid", "liquid 0", "cap"]);
  });

  test("a box is not clicked again on a Frame from before the first click", async () => {
    let stallsUntil = 0;
    const game = setUp({
      keepsOrder: true,
      onClick: (click) => {
        if (click === "cap" && stallsUntil === 0) {
          stallsUntil = game.now() + 4000;
        }
      },
      late: (click, n) => (click === "cap" && n === 1 ? 4000 : 0),
      isFrozen: () => game.now() < stallsUntil,
    });
    await game.run();
    expect(game.count("cap")).toBe(1);
    expect(game.count("decant")).toBe(1);
    expect(game.state.liquidLevels[0]!.cap.level).toBe(2);
  });

  test("DECANT is not clicked once the panel changed under it", async () => {
    for (const change of ["rate", "liquid 1", "none"]) {
      let hasChanged = true;
      for (let nth = 1; hasChanged; nth++) {
        const game = setUp();
        const { readSlots } = game.deps.game;
        const { state } = game;
        let looks = 0;
        let sent = 0;
        hasChanged = false;
        await game.run({
          game: {
            ...game.deps.game,
            readSlots: (...args) => {
              // Before the nth look at a panel with the box picked.
              const isLook = args[0].positions.some(
                ({ x, y }) => x === TITLE.x && y === TITLE.y
              );
              if (
                isLook &&
                !hasChanged &&
                state.box === "cap" &&
                ++looks === nth
              ) {
                hasChanged = true;
                sent = game.count("decant");
                if (change === "liquid 1") {
                  state.picked = { at: "liquid", liquid: 1 };
                } else {
                  state.box = change === "rate" ? "rate" : null;
                }
              }
              return readSlots(...args);
            },
          },
        });
        expect(state.liquidLevels[0]!.rate).toEqual(at());
        expect(state.liquids[1]).toBe(50);
        expect(state.poured.length).toBe(game.count("decant"));
        if (change !== "none" && sent === 0 && hasChanged) {
          expect(state.liquids[0]).toBeGreaterThanOrEqual(49);
        }
      }
    }
  });

  test("a click that takes too much ends the Run while the panel can show it", async () => {
    const game = setUp({ takes: () => 7, liquidLevels: PAID_TWICE });
    expect((await failure(game.run())).message).toContain(
      "1 click took more than the 2 liquid"
    );
    expect(game.count("decant")).toBe(1);
    expect(game.logs.at(-1)).toContain("at most 7 liquid");
    expect(game.logs.at(-1)).toContain("level 0 to 2");
    expect(game.state.at).toBe("world");
    // From 1,000 on it cannot: that is for the Save to tell.
    const many = setUp({
      takes: () => 7,
      liquidLevels: PAID_TWICE,
      liquids: [5000, 5000, 5000, 5000],
    });
    await many.run();
    expect(many.count("decant")).toBe(2);
  });

  test("after that no Run clicks DECANT before the app restarts", async () => {
    let taken = 7;
    const game = setUp({ takes: () => taken, liquidLevels: PAID_TWICE });
    await failure(game.run());
    taken = 1;
    game.memory.newStart();
    game.memory.forgetGame(NOW - 5 * MINUTE);
    const { length } = game.state.clicks;
    await game.run();
    expect(game.state.clicks).toHaveLength(length);
    expect(game.logs.at(-1)).toContain("until the app restarts");
  });

  test("an amount that does not read is said, and the click goes out", async () => {
    const game = setUp({ covered: (read) => read === "held" });
    await game.run();
    expect(game.count("decant")).toBe(1);
    expect(game.said()).toContain("what the next click takes is not checked");
  });

  test("a box that takes two clicks each time is left out after three visits", async () => {
    const game = setUp({ loses: (click, n) => click === "cap" && n % 2 === 1 });
    await game.run();
    expect(game.count("cap")).toBe(6);
    expect(game.count("decant")).toBe(0);
    expect(game.said()).toContain("loses its clicks, or shows them late");
    expect(game.state.at).toBe("world");
  });

  test("the reason is told when too little liquid is free", async () => {
    const game = setUp({ liquids: [1, 50, 50, 50] });
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.logs[0]).toContain("leave too little liquid for a click");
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
    const { cap, rate } = game.state.liquidLevels[0]!;
    expect(rate.level).toBeGreaterThan(0);
    expect(cap).toEqual(at(90));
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

  test("a lost click is not sent again, and three in a row end it", async () => {
    const all = setUp(FULL);
    await all.run();
    const once = setUp({
      ...FULL,
      loses: (click, n) => click === "decant" && n === 2,
    });
    await once.run();
    expect(once.count("decant")).toBe(all.count("decant"));
    expect(once.state.liquids[0]).toBe(all.state.liquids[0]! + 1);
    const none = setUp({ ...FULL, loses: (click) => click === "decant" });
    await none.run();
    expect(none.count("decant")).toBe(3);
    expect(none.said()).toContain("does not fall after 3 clicks");
    expect(none.state.at).toBe("world");
  });

  test("a stall is waited for, with no click before what the last one did shows", async () => {
    const all = setUp(FULL);
    await all.run();
    let sentAt = 0;
    const gaps: number[] = [];
    const game = setUp({
      ...FULL,
      late: (click) => (click === "decant" ? 600 : 0),
      onClick: (click) => {
        if (click === "decant") {
          gaps.push(game.now() - sentAt);
          sentAt = game.now();
        }
      },
    });
    await game.run();
    expect(game.count("decant")).toBe(all.count("decant"));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(600);
    expect(game.state.liquids[0]).toBe(all.state.liquids[0]!);
  });

  test("Frames that freeze and go on again are a wait, not more clicks", async () => {
    const all = setUp(FULL);
    await all.run();
    let until = 0;
    const early: number[] = [];
    const game = setUp({
      ...FULL,
      keepsOrder: true,
      // What a click did shows with the first new Frame.
      late: (click) => (click === "decant" ? 2000 : 0),
      isFrozen: () => game.now() < until,
      onClick: (click) => {
        if (click === "decant") {
          if (game.now() < until) {
            early.push(game.now());
          }
          until = game.now() + 2000;
        }
      },
    });
    await game.run();
    expect(early).toEqual([]);
    expect(game.count("decant")).toBe(all.count("decant"));
    expect(game.state.liquids).toEqual(all.state.liquids);
  });

  test("Frozen Frames end it, with one click out at the most", async () => {
    const game = setUp({
      ...FULL,
      isFrozen: ({ clicks }) =>
        clicks.filter((c) => c === "decant").length >= 2,
    });
    expect(await failure(game.run())).toBeInstanceOf(FrozenFrames);
    expect(game.count("decant")).toBe(2);
    expect(game.state.clicks.at(-1)).toBe("decant");
  });

  test.each([1, 3])(
    "it ends when click %i takes more than a click can take",
    async (nth) => {
      const game = setUp({ ...FULL, takes: (n) => (n === nth ? 7 : 2) });
      expect((await failure(game.run())).message).toContain("took more than");
      expect(game.count("decant")).toBe(nth);
      expect(game.state.at).toBe("world");
      expect(game.logs.at(-1)).toContain(`at most ${2 * nth + 5} liquid went`);
      // What went is counted, by 2 a click or more.
      const left = game.memory.account(
        game.deps.save.latest()!.save,
        NOW - MINUTE
      )!.liquids[0];
      expect(left).toMatchObject({ amount: 95 - 2 * nth - 5 });
    }
  );

  test("the panel counts over a Save that is behind", async () => {
    const game = setUp({
      ...FULL,
      liquids: [40, 0, 0, 0],
      saved: { liquids: [95, 0, 0, 0] },
    });
    await game.run();
    expect(game.count("decant")).toBe(0);
    expect(game.state.liquids[0]).toBe(40);
    expect(game.logs.at(-1)).toContain("nothing would run over");
  });

  test("the Save counts where the panel shows more", async () => {
    const setup = (amount: number) =>
      setUp({
        ...FULL,
        liquids: [amount, 0, 0, 0],
        saved: { liquids: [92, 0, 0, 0] },
      });
    const same = setup(92);
    await same.run();
    expect(same.count("decant")).toBeGreaterThan(0);
    const more = setup(99);
    await more.run();
    expect(more.count("decant")).toBe(same.count("decant"));
  });

  test("a liquid that a newer Save brings is left to the next Run", async () => {
    const game = setUp({
      ...FULL,
      liquids: [95, 0, 95, 0],
      caps: [100, 10, 100, 10],
      saved: { liquids: [95, 0, 0, 0] },
    });
    const newer = alchemySave({
      levels: { 0: 1 },
      posts: ["none", "none"],
      liquids: [95, 0, 95, 0],
      liquidLevels: FULL.liquidLevels,
      equinox: 0,
      boron: 0,
      builtAt: NOW - MINUTE / 2,
    });
    const { save } = game.deps;
    await game.run({
      save: {
        ...save,
        latest: () => {
          const latest = save.latest()!;
          return game.count("liquid 0") === 0
            ? latest
            : {
                ...latest,
                save: newer,
                lastUpdated: newer.lastUpdated ?? null,
              };
        },
      },
    });
    expect(game.count("decant")).toBeGreaterThan(0);
    expect(game.count("liquid 2")).toBe(0);
    expect(game.state.liquids[2]).toBe(95);
    expect(game.logs.at(-1)).toContain("left to the next Run");
  });

  test("is left alone while its switch is off", async () => {
    const game = setUp({ ...FULL, settings: { poursOverflow: false } });
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.logs).toHaveLength(1);
    expect(game.logs[0]).toStartWith("info");
    expect(game.logs[0]).toContain("switched off");
    expect(ALCHEMY_DEFAULTS.poursOverflow).toBe(false);
  });

  test("takes only so many clicks a Run", async () => {
    const game = setUp({
      ...FULL,
      liquids: [900, 0, 0, 0],
      caps: [200, 10, 10, 10],
    });
    await game.run();
    expect(game.count("decant")).toBe(MOST_OVERFLOW_CLICKS);
    expect(game.logs.at(-1)).toContain("more would run over");
  });

  test.each<[string, Partial<Setup>]>([
    ["as it should", {}],
    ["too much", { takes: () => 15 }],
    ["nothing, as each is lost", { loses: (click) => click === "decant" }],
    ["late", { late: (click) => (click === "decant" ? 3000 : 0) }],
  ])("is left alone from 1,000 on, where a click takes %s", async (_, more) => {
    for (const held of [1000, 5000, 12_400, 124_000]) {
      const game = setUp({
        ...FULL,
        liquids: [held, 0, 0, 0],
        caps: [200, 10, 10, 10],
        ...more,
      });
      await game.run();
      expect(game.count("decant")).toBe(0);
      expect(game.said()).toContain("too coarsely to see what a click takes");
      expect(game.logs.at(-1)).toContain("1 liquid that may run over left out");
      expect(game.logs.at(-1)).not.toContain("nothing more");
    }
  });

  test("a click is not made up for by those that took less", async () => {
    const game = setUp({ ...FULL, takes: (n) => (n === 4 ? 4 : 1) });
    expect((await failure(game.run())).message).toContain("took more than");
    expect(game.count("decant")).toBe(4);
  });

  test("the level is told of a pour that ends early", async () => {
    const game = setUp({
      ...FULL,
      takes: () => 2,
      loses: (click, n) => click === "decant" && n > 2,
    });
    await game.run();
    expect(game.count("decant")).toBe(5);
    expect(game.logs.at(-1)).toContain(
      "Rate of liquid 1: level 0 to 1, 5 clicks"
    );
    expect(game.logs.at(-1)).toContain("1 liquid that may run over left out");
  });

  test("a number that stands on one Frame only is not believed", async () => {
    const game = setUp(FULL);
    const { game: eyes, now } = game.deps;
    const { state } = game;
    let until = Number.POSITIVE_INFINITY;
    /** For 200 ms after a click the same Frame of the text comes back, with
     *  another number over it. */
    const flies = async <R extends { frame?: string }>(
      read: () => Promise<R>
    ): Promise<R> => {
      if (game.count("decant") !== 1) {
        return read();
      }
      until = Math.min(until, now() + 200);
      if (now() >= until) {
        return read();
      }
      state.liquids[0]! -= 50;
      const seen = await read();
      state.liquids[0]! += 50;
      return { ...seen, frame: "one" };
    };
    await game.run({
      game: {
        ...eyes,
        readText: (...args) => flies(() => eyes.readText(...args)),
        readTexts: (...args) => flies(() => eyes.readTexts(...args)),
      },
    });
    expect(game.count("decant")).toBeGreaterThan(2);
    expect(game.said()).not.toMatch(/warn|error/);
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

describe("a limit of clicks on DECANT", () => {
  const PAID = liquidLevelPrice(90);
  const BOTH_HALVES: Setup = {
    ...FULL,
    liquidLevels: only(0, { cap: at(90, PAID) }).with(1, {
      cap: at(0, liquidLevelPrice(0)),
      rate: at(),
    }),
    liquids: [95, 9, 0, 0],
  };

  test("of one lets one out, and says what is left", async () => {
    const game = setUp(BOTH_HALVES);
    await game.run({}, undefined, 1);
    expect(game.count("decant")).toBe(1);
    expect(game.state.liquids).toEqual([94, 9, 0, 0]);
    expect(game.logs.at(-1)).toContain("started for at most 1 click");
    expect(game.logs.at(-1)).toContain(
      "still pays for 1 level of Cap of liquid 2"
    );
    expect(game.logs.at(-1)).toContain("was not looked at");
    expect(game.state.at).toBe("world");
  });

  test.each(["stored", "overflow"] as const)(
    "of one counts a click the game loses: the %s half",
    async (half) => {
      const game = setUp({
        ...BOTH_HALVES,
        loses: (click) => click === "decant",
      });
      await game.run({}, [half], 1);
      expect(game.count("decant")).toBe(1);
      expect(game.logs.at(-1)).toContain("started for at most 1 click");
      expect(game.state.at).toBe("world");
    }
  );

  test("is one for both halves", async () => {
    const all = setUp(BOTH_HALVES);
    await all.run();
    const whole = all.count("decant");
    expect(whole).toBeGreaterThan(4);
    for (let most = 1; most <= whole + 1; most++) {
      const game = setUp(BOTH_HALVES);
      await game.run({}, undefined, most);
      expect(game.count("decant")).toBe(Math.min(most, whole));
      if (most > 2 && most < whole) {
        expect(game.logs.at(-1)).toMatch(/\d+ clicks? more would go into/);
      }
    }
  });

  test("Frozen Frames after the last click let no other click out", async () => {
    const game = setUp({
      ...FULL,
      isFrozen: ({ clicks }) => clicks.includes("decant"),
    });
    expect(await failure(game.run({}, ["overflow"], 1))).toBeInstanceOf(
      FrozenFrames
    );
    expect(game.state.clicks.at(-1)).toBe("decant");
  });
});

/** Stops the Run in place of the click after so many. */
const stopAt = async (
  game: ReturnType<typeof setUp>,
  stop: number
): Promise<void> => {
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
};

/** The player closed Alchemy since, or left it as it was: with a panel open and
 *  a box picked on it. */
const leftAs = (
  { state }: ReturnType<typeof setUp>,
  staysOpen: boolean
): void => {
  if (state.at !== "alchemy" || !staysOpen) {
    state.at = "world";
    state.picked = null;
  }
};

test("a stop at any click sends no more, and the next start ends the job", async () => {
  const whole = setUp();
  await whole.run();
  const clicks = whole.state.clicks.length;
  expect(clicks).toBeGreaterThan(5);
  for (let stop = 1; stop < clicks; stop++) {
    for (const staysOpen of [false, true]) {
      const game = setUp();
      await stopAt(game, stop);
      leftAs(game, staysOpen);
      await game.run();
      expect(game.state.liquidLevels[0]!.cap.level).toBe(2);
      expect(game.count("decant")).toBeLessThanOrEqual(1);
      expect(game.state.poured.length).toBe(game.count("decant"));
    }
  }
});

test("a stop at any click for what runs over leaves no more than the rest to do", async () => {
  const whole = setUp({ ...FULL, takes: () => 2 });
  await whole.run();
  const all = whole.count("decant");
  expect(all).toBeGreaterThan(3);
  for (let stop = 1; stop < whole.state.clicks.length; stop++) {
    for (const staysOpen of [false, true]) {
      const game = setUp({ ...FULL, takes: () => 2 });
      await stopAt(game, stop);
      leftAs(game, staysOpen);
      await game.run();
      // The one that the stop held back counts as sent.
      expect(game.count("decant")).toBeGreaterThanOrEqual(all - 1);
      expect(game.count("decant")).toBeLessThanOrEqual(all);
      expect(game.state.liquids[0]).toBe(95 - 2 * game.count("decant"));
      expect(game.state.liquidLevels[0]!.cap).toEqual(at(90));
    }
  }
});

test("the fake game: a late box click hits what lies there once it lands", async () => {
  // Rate of the first liquid lies on DECANT of the third.
  const { deps, state } = setUp({
    at: "alchemy",
    tab: "liquid",
    late: (click) => (click === "rate" ? 1000 : 0),
  });
  state.picked = { at: "liquid", liquid: 0 };
  await deps.game.click(liquidBoxPoint(0, "rate"));
  state.picked = { at: "liquid", liquid: 2 };
  state.box = "cap";
  await deps.wait(1000);
  expect(state.poured).toEqual(["decant"]);
  expect(state.liquids[2]).toBe(49);
  expect(state.box).toBe("cap");
});

test("the fake game: a late box click picks or drops the box of another liquid", async () => {
  // Cap of the first liquid lies on Rate of the third.
  const { deps, state } = setUp({
    at: "alchemy",
    tab: "liquid",
    late: (click) => (click === "cap" ? 1000 : 0),
  });
  for (const box of ["rate", null]) {
    state.picked = { at: "liquid", liquid: 0 };
    await deps.game.click(liquidBoxPoint(0, "cap"));
    state.picked = { at: "liquid", liquid: 2 };
    await deps.wait(1000);
    expect(state.box).toBe(box as typeof state.box);
  }
});

test("after a Game restart it waits for a Save of the new game", async () => {
  const game = setUp();
  game.memory.forgetGame(NOW);
  await game.run();
  expect(game.state.clicks).toEqual([]);
  expect(game.said()).toContain("the game was started");
});
