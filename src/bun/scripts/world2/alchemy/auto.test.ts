// Alchemy Auto's Run on a fake Game that answers clicks as the game's code does
// (#709).

import { describe, expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import { bubbleAt } from "../../../../shared/alchemy/bubbles";
import type { AlchemyCycleSummary } from "../../../../shared/alchemy/cycle-summary";
import type {
  AlchemyDay,
  AlchemySwitches,
} from "../../../../shared/alchemy/due";
import {
  ALCHEMY_DEFAULTS,
  type AlchemySettings,
} from "../../../../shared/alchemy/settings";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { type AutoDeps, runAlchemyAuto } from "./auto";
import { createAutoMemory } from "./auto-memory";
import type { CoinDay } from "./coin-day";
import { createAlchemyMemory } from "./memory";
import { answerAlchemy } from "./planning-job";
import { alchemySave, type SavedAccount } from "./testing/alchemy-save";
import { createAlchemySim, type SimOptions } from "./testing/alchemy-sim";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const CLOCK = { time: NOW / 1000, toReset: 10 * 3600 };

/** By `flatIndex`: one that a normal upgrade raises, and one dear enough for a
 *  Particle upgrade. */
const QUICC = 36;
const BOW_JACK = 45;
const LEVELS = {
  0: 400,
  35: 400,
  [QUICC]: 40,
  40: 400,
  [BOW_JACK]: 900,
  70: 400,
  105: 400,
};
const ITEM = bubbleAt(QUICC)!.material!.item;

/** Only those two, each up to its goal. */
const ONLY: Partial<AlchemySettings> = {
  goals: [
    { flatIndex: BOW_JACK, level: 1000 },
    { flatIndex: QUICC, level: 41 },
  ],
  stopAt: 1,
  skippedBubbles: Array.from({ length: 140 }, (_, i) => i).filter(
    (i) => i !== QUICC && i !== BOW_JACK
  ),
};

/** All at their highest but New Bubble of the third cauldron. */
const PAID = {
  cauldron: Array.from({ length: 12 }, (_, i) =>
    i === 7 ? 0 : [150, 125, 100][i % 3]!
  ),
  liquid: Array.from({ length: 8 }, (_, i) => [100, 80][i % 2]!),
  vials: [15, 45],
  player: [0, 0],
};
const SIGILS = Array.from({ length: 24 }, () => ({ tier: 4, charge: 0 }));

type Setup = Omit<Partial<SimOptions>, "save" | "levels"> & {
  /** What the Save says, where the game shows something else. */
  saved?: Partial<SavedAccount>;
  switches?: Partial<AlchemySwitches>;
  /** What was on disk before the app started. */
  day?: AlchemyDay | null;
};

const setUp = ({
  saved,
  switches,
  day = null,
  left = 2,
  coins = 40_000,
  ...options
}: Setup & { coins?: number } = {}) => {
  const account = {
    levels: LEVELS,
    left,
    storage: { [ITEM]: 5e6 },
    sigils: SIGILS,
    isLabBonusOn: true,
    coins,
    clock: CLOCK,
    particles: 5e8,
    paid: structuredClone([
      PAID.cauldron,
      PAID.liquid,
      PAID.vials,
      PAID.player,
    ]),
    builtAt: NOW - MINUTE,
    ...saved,
  };
  const save = alchemySave(account);
  const sim = createAlchemySim({
    save,
    levels: LEVELS,
    left,
    posts: ["none"],
    particles: 5e8,
    storage: account.storage,
    sigils: SIGILS.map((sigil) => ({
      ...sigil,
      opened: [true, true, true, true, true],
    })),
    payToWin: { levels: structuredClone(PAID), coins },
    discounts: parseAlchemy(save)!.discounts,
    at: "world",
    ...options,
  });
  const disk: { day: AlchemyDay | null; coins: CoinDay | null } = {
    day,
    coins: null,
  };
  const newApp = (startedAt = NOW - 10 * MINUTE) => ({
    auto: createAutoMemory({
      store: {
        read: () => disk.day,
        write: (next) => {
          disk.day = next;
        },
      },
    }),
    memory: createAlchemyMemory(undefined, startedAt),
  });
  let app = newApp();
  const kept: AlchemyCycleSummary[] = [];
  const run = async (more: Partial<AutoDeps> = {}) => {
    const result = await runAlchemyAuto({
      ...sim.deps,
      ...app,
      coinDay: {
        read: () => disk.coins,
        write: (next) => {
          disk.coins = next;
        },
      },
      plan: (async (request: never) =>
        answerAlchemy(request)) as unknown as AutoDeps["plan"],
      sessionId: "a",
      settings: {
        ...ALCHEMY_DEFAULTS,
        ...ONLY,
        switches: { ...ALCHEMY_DEFAULTS.switches, ...switches },
      },
      keep: (summary) => kept.push(summary),
      ...more,
    });
    // As the Script does once the Run is over.
    if (result.day !== null) {
      app.auto.keepDay(result.day);
    }
    return result;
  };
  return {
    ...sim,
    disk,
    kept,
    run,
    app: () => app,
    restartApp: () => {
      app = newApp(sim.now());
    },
    /** A Save of the game as it stands. */
    newSave: () => {
      const { state } = sim;
      const { levels } = state.payToWin!;
      const next = alchemySave({
        ...account,
        levels: { ...state.levels },
        left: state.left,
        particles: state.particles,
        liquids: state.liquids,
        storage: state.storage,
        posts: state.posts,
        tags: state.tags,
        tagsBought: state.tagsBought,
        coins: state.payToWin!.coins,
        paid: [levels.cauldron, levels.liquid, levels.vials, levels.player],
        builtAt: sim.now(),
      });
      return {
        latest: () => ({
          save: next,
          lastUpdated: sim.now(),
          receivedAt: sim.now(),
          fromCache: false,
        }),
        waitForNewer: async () => null,
      };
    },
    said: () => sim.logs.join("\n"),
  };
};

const ends = (kept: readonly AlchemyCycleSummary[]) =>
  Object.fromEntries(kept.at(-1)!.parts.map(({ part, kind }) => [part, kind]));
const OFF: AlchemySwitches = {
  posts: false,
  coins: false,
  prisma: false,
  particles: false,
  cauldrons: false,
  liquids: false,
  vials: false,
  bubbles: false,
};
const minutesTo = (at: number, from: number) =>
  Math.round((at - from) / MINUTE);

describe("an Alchemy Cycle", () => {
  test("the first of a day: all that is on, in the order, Alchemy opened once", async () => {
    const game = setUp();
    const result = await game.run();
    const [cycle] = game.kept;
    expect(cycle!.parts.map(({ part }) => part)).toEqual([
      "sigils",
      "coins",
      "characters",
      "particles",
      "cauldrons",
      "stored",
      "bubbles",
      "overflow",
    ]);
    expect(ends(game.kept)).toMatchObject({
      coins: "done",
      particles: "done",
      bubbles: "done",
    });
    expect(cycle).toMatchObject({
      ended: "done",
      why: null,
      cause: "newDay",
      particleUpgrades: { before: 2, left: 0 },
    });
    expect(game.state.bought).toEqual([BOW_JACK, BOW_JACK]);
    expect(game.state.upgraded.map(({ bubble }) => bubble)).toEqual([QUICC]);
    expect(game.state.at).toBe("world");
    expect(result.work).toEqual({ kind: "done" });
    expect(game.disk.day!.fullAt).not.toBeNull();
  });

  test("the panel a job leaves open is gone before the next one clicks", async () => {
    const game = setUp();
    await game.run();
    const { clicks } = game.state;
    expect(clicks).toContain("character 0");
    // A click that lands on a panel in place of a Bubble.
    expect(clicks).not.toContain("place");
    expect(clicks.filter((click) => click === "exit")).toHaveLength(1);
  });

  test("the summary says what rose and what was spent", async () => {
    const game = setUp();
    await game.run();
    const [cycle] = game.kept;
    const rose = cycle!.parts.flatMap((part) => part.rose);
    expect(rose).toContainEqual(
      expect.objectContaining({ bubble: QUICC, from: 40, to: 41 })
    );
    expect(cycle!.spent.particles).toBeGreaterThan(0);
    expect(cycle!.spent.coins).toBe(40_000 - game.state.payToWin!.coins);
    expect(cycle!.spent.materials[ITEM]).toBeGreaterThanOrEqual(
      5e6 - game.state.storage[ITEM]!
    );
  });

  test("the next Run of the day buys nothing twice, also in a new app", async () => {
    const game = setUp();
    await game.run();
    const clicks = game.state.clicks.length;
    const again = await game.run();
    expect(again.work.kind).toBe("nothingDue");
    expect(game.state.clicks).toHaveLength(clicks);

    game.restartApp();
    // The Save is still the one from before.
    expect((await game.run()).work.kind).toBe("failed");
    await game.deps.wait(MINUTE);
    const started = await game.run({ save: game.newSave() });
    expect(started.work.kind).toBe("nothingDue");
    expect(game.state.clicks).toHaveLength(clicks);
    expect(game.kept).toHaveLength(1);
  });

  test("a switch that is off keeps its job out, and prisma is off at first", async () => {
    const game = setUp({ switches: { coins: false }, fragments: 100 });
    await game.run();
    expect(ends(game.kept)).not.toHaveProperty("coins");
    expect(ends(game.kept)).not.toHaveProperty("prisma");
    expect(game.state.payToWin!.coins).toBe(40_000);
    expect(game.state.prismatic).toEqual([]);
  });
});

describe("DECANT that takes more than it can", () => {
  const PAID_LEVEL = { level: 0, progress: 1000 };
  const LEVELS_PAID = Array.from({ length: 4 }, () => ({
    cap: { ...PAID_LEVEL },
    rate: { ...PAID_LEVEL },
  }));
  const decants = ({ state }: ReturnType<typeof setUp>) =>
    state.clicks.filter((click) => click === "decant").length;

  test("is not clicked again before the app restarts", async () => {
    let taken = 7;
    const game = setUp({
      switches: { ...OFF, liquids: true },
      liquids: [500, 500, 500, 500],
      liquidLevels: LEVELS_PAID,
      saved: { liquids: [500, 500, 500, 500], liquidLevels: LEVELS_PAID },
      takes: () => taken,
    });
    const first = await game.run();
    expect(first.work.kind).toBe("failed");
    expect(decants(game)).toBe(1);
    taken = 1;
    const { length } = game.state.clicks;
    for (const wait of [5 * MINUTE, HOUR, 5 * HOUR]) {
      await game.deps.wait(wait);
      const { work } = await game.run({ save: game.newSave() });
      expect(work.kind).toBe("nothingDue");
      expect("why" in work && work.why).toContain("until the app restarts");
    }
    // Asked for it, too.
    const asked = { jobs: ["stored"] };
    await game.run({ ...asked, save: game.newSave() });
    expect(game.state.clicks).toHaveLength(length);

    game.restartApp();
    await game.deps.wait(MINUTE);
    await game.run({ ...asked, save: game.newSave() });
    expect(decants(game)).toBeGreaterThan(1);
  });
});

describe("nothing due", () => {
  test("no input, one line, a time to come back and no summary", async () => {
    const game = setUp({ switches: { ...OFF, vials: true } });
    const { nextRunAt, work, jobs } = await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.kept).toEqual([]);
    expect(
      game.logs.filter((line) => line.includes("nothing due"))
    ).toHaveLength(1);
    expect(work.kind).toBe("nothingDue");
    expect(minutesTo(nextRunAt, game.now())).toBe(60);
    // All that is on ended: the end is about the whole.
    expect(jobs).toBeUndefined();
  });

  test("without a Save, and with one from before the app started", async () => {
    const none = setUp();
    const first = await none.run({
      save: { latest: () => null, waitForNewer: async () => null },
    });
    expect(first.work.kind).toBe("failed");
    expect(minutesTo(first.nextRunAt, none.now())).toBe(5);

    const old = setUp({ saved: { builtAt: NOW - 11 * MINUTE } });
    const second = await old.run();
    expect(second.work.kind).toBe("failed");
    expect(minutesTo(second.nextRunAt, old.now())).toBe(1);
    expect([...none.state.clicks, ...old.state.clicks]).toEqual([]);
  });

  test("no Save of the day that has begun", async () => {
    const game = setUp({ saved: { clock: { ...CLOCK, toReset: 30 } } });
    const { work, nextRunAt } = await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(work.kind).toBe("failed");
    expect(minutesTo(nextRunAt, game.now())).toBe(5);
  });

  test("without the worker it buys nothing and says so", async () => {
    const game = setUp();
    const { work } = await game.run({
      plan: async () => {
        throw new Error("no worker");
      },
    });
    expect(game.state.clicks).toEqual([]);
    expect(work).toMatchObject({ kind: "failed" });
    expect(game.said()).toContain("nothing is bought: no worker");
  });
});

describe("a Run asked for some jobs", () => {
  test("does those alone, names them, and is not the day's Cycle", async () => {
    const game = setUp();
    const { jobs, work } = await game.run({ jobs: ["coins"] });
    expect(work).toEqual({ kind: "done" });
    expect(jobs).toEqual(["coins"]);
    expect(ends(game.kept)).toEqual({ coins: "done" });
    expect(game.kept[0]!.cause).toBe("asked");
    expect(game.state.bought).toEqual([]);
    expect(game.disk.day).toMatchObject({ fullAt: null, ended: ["coins"] });
  });

  test("leaves the time the Auto comes back as it was", async () => {
    const game = setUp();
    const { nextRunAt } = await game.run();
    const asked = await game.run({ jobs: ["bubbles"] });
    expect(asked.nextRunAt).toBe(nextRunAt);
  });

  test("one that is switched off is refused, and never named", async () => {
    const game = setUp({ switches: { bubbles: false } });
    const refused = await game.run({ jobs: ["bubbles", "prisma"] });
    expect(refused).toMatchObject({ work: { kind: "nothingDue" }, jobs: [] });
    expect(game.state.clicks).toEqual([]);

    const some = await game.run({ jobs: ["bubbles", "coins"] });
    expect(some.jobs).toEqual(["coins"]);
  });

  test("one that no Run can be asked for is an error", async () => {
    const game = setUp();
    const { work } = await game.run({ jobs: ["dance"] });
    expect(work).toMatchObject({ kind: "failed", mayTryAgain: false });
    expect(game.state.clicks).toEqual([]);
  });

  test("the last job of the day to end leaves the names out", async () => {
    const game = setUp({ switches: { ...OFF, coins: true, vials: true } });
    // Its own Run then finds all of it done.
    expect((await game.run({ jobs: ["coins"] })).jobs).toEqual(["coins"]);
    const { jobs, work } = await game.run();
    expect(work.kind).toBe("nothingDue");
    expect(jobs).toBeUndefined();
  });
});

describe("what goes wrong", () => {
  test("a failed job does not stop the others, and comes back alone", async () => {
    const game = setUp({ covered: (read) => read === "paid level" });
    const { nextRunAt, work } = await game.run();
    expect(ends(game.kept)).toMatchObject({
      coins: "failed",
      particles: "done",
      bubbles: "done",
    });
    expect(work.kind).toBe("failed");
    expect(game.kept[0]!.ended).toBe("failed");
    expect(minutesTo(nextRunAt, game.now())).toBe(5);
    // It counts as the Cycle of the day.
    expect(game.disk.day!.fullAt).not.toBeNull();
    expect(game.disk.day!.ended).not.toContain("coins");

    await game.deps.wait(5 * MINUTE);
    const again = await game.run();
    expect(ends(game.kept)).toEqual({ coins: "failed" });
    expect(again.jobs).toEqual(["coins"]);
    expect(minutesTo(again.nextRunAt, game.now())).toBe(10);
  });

  describe("the second try of a day, as the Daily Auto asks for it", () => {
    /** A first Run on which Pay 2 Win failed; `heal` makes it read again. */
    const failedOnce = async (switches: Partial<AlchemySwitches> = {}) => {
      let isBroken = true;
      const game = setUp({
        covered: (read) => isBroken && read === "paid level",
        switches,
      });
      const first = await game.run();
      return {
        game,
        first,
        heal: () => {
          isBroken = false;
        },
      };
    };

    test("a full Cycle with a failed job: failed as a whole, to be tried again", async () => {
      const { first } = await failedOnce();
      expect(first.work).toMatchObject({ kind: "failed", mayTryAgain: true });
      expect(first.jobs).toBeUndefined();
    });

    test("it goes well and the day is whole: done, with no names", async () => {
      const { game, heal } = await failedOnce();
      heal();
      // At once: not only when the Auto would have come back.
      const { jobs, work } = await game.run();
      expect(ends(game.kept)).toEqual({ coins: "done" });
      expect(work).toEqual({ kind: "done" });
      expect(jobs).toBeUndefined();
      expect(game.state.bought).toHaveLength(2);
    });

    test("it goes well and something is still open: it names what it did", async () => {
      const { game, heal } = await failedOnce({ bubbles: false });
      heal();
      // `bubbles` was switched on since the day's Cycle.
      const { jobs, work } = await game.run({
        settings: { ...ALCHEMY_DEFAULTS, ...ONLY },
      });
      expect(ends(game.kept)).toEqual({ coins: "done" });
      expect(work).toEqual({ kind: "done" });
      expect(jobs).toEqual(["coins"]);
    });

    test("it fails again: failed, and the Auto comes back by its own time", async () => {
      const { game } = await failedOnce();
      const { nextRunAt, work } = await game.run();
      expect(work).toMatchObject({ kind: "failed", mayTryAgain: true });
      expect(minutesTo(nextRunAt, game.now())).toBe(10);
    });

    test("nothing is left to do of it: no input, and the day is whole", async () => {
      const { game } = await failedOnce();
      const clicks = game.state.clicks.length;
      // The player spent the coins meanwhile.
      game.app().memory.spentCoins(40_000, game.now());
      const { jobs, work } = await game.run();
      expect(game.state.clicks).toHaveLength(clicks);
      expect(game.kept).toHaveLength(1);
      expect(work.kind).toBe("nothingDue");
      expect(jobs).toBeUndefined();
      expect(game.app().auto.session().failed).toBeNull();
    });

    test("it is switched off by now: no input, and nothing waits for it", async () => {
      const { game } = await failedOnce();
      const clicks = game.state.clicks.length;
      const { work } = await game.run({
        settings: {
          ...ALCHEMY_DEFAULTS,
          ...ONLY,
          switches: { ...ALCHEMY_DEFAULTS.switches, coins: false },
        },
      });
      expect(work.kind).toBe("nothingDue");
      expect(game.state.clicks).toHaveLength(clicks);
      expect(game.app().auto.session().failed).toBeNull();
    });
  });

  test("another try is refused only where none can help", async () => {
    const mayTryAgain = async (more: Partial<AutoDeps>) => {
      const { work } = await setUp().run(more);
      return work.kind === "failed" ? work.mayTryAgain : work.kind;
    };
    expect(await mayTryAgain({ jobs: ["dance"] })).toBe(false);
    expect(
      await mayTryAgain({
        save: { latest: () => null, waitForNewer: async () => null },
      })
    ).toBe(true);
    expect(
      await mayTryAgain({
        plan: async () => {
          throw new Error("no worker");
        },
      })
    ).toBe(true);
  });

  test("Frozen Frames end it with no more input", async () => {
    const game = setUp({
      isFrozen: ({ clicks }) => clicks.length > 6,
    });
    const { nextRunAt, work } = await game.run();
    expect(work.kind).toBe("failed");
    expect(game.kept[0]!.ended).toBe("frozen");
    expect(minutesTo(nextRunAt, game.now())).toBe(1);
    expect(game.disk.day!.fullAt).toBeNull();
    expect(game.state.clicks.length).toBeLessThan(15);
  });

  test("a stop marks the Cycle, sends nothing more, and the next one plans anew", async () => {
    const game = setUp();
    let isStopped = false;
    const stopped = game.run({
      wait: async (ms) => {
        if (game.state.bought.length > 0) {
          isStopped = true;
          throw new OperationCancelledError();
        }
        await game.deps.wait(ms);
      },
    });
    await expect(stopped).rejects.toBeInstanceOf(OperationCancelledError);
    expect(isStopped).toBe(true);
    expect(game.kept[0]!.ended).toBe("stopped");
    expect(game.state.bought).toHaveLength(1);
    expect(game.app().auto.state()).toMatchObject({
      running: null,
      next: null,
    });
    await game.deps.closePanels();
    await game.run();
    // One of the two is spent: only the other is bought.
    expect(game.state.bought).toHaveLength(2);
  });

  test("after a Game restart it buys only by a newer Save", async () => {
    const game = setUp();
    await game.run();
    const clicks = game.state.clicks.length;
    game.app().memory.forgetGame(game.now());
    game.app().auto.forgetGame();
    const { work } = await game.run();
    expect(work.kind).toBe("failed");
    expect(game.said()).toContain("before the game was started again");
    expect(game.state.clicks).toHaveLength(clicks);
  });
});

test("a Save from hours later in the day: the regular Cycle", async () => {
  const day = {
    reset: NOW + 10 * HOUR,
    fullAt: NOW - 5 * HOUR,
    ended: [],
  };
  const game = setUp({ day });
  await game.run();
  expect(game.kept[0]!.cause).toBe("regular");
});
