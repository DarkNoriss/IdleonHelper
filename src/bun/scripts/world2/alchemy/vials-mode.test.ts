// The `vials` mode on a fake Game that answers clicks as the game's code does
// (#704).

import { describe, expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import {
  ALCHEMY_DEFAULTS,
  type AlchemySettings,
} from "../../../../shared/alchemy/settings";
import { VIALS } from "../../../../shared/alchemy/vials";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { createAlchemyMemory } from "./memory";
import { answerAlchemy } from "./planning-job";
import { alchemySave, type SavedAccount } from "./testing/alchemy-save";
import { createAlchemySim, type SimOptions } from "./testing/alchemy-sim";
import { runVials } from "./vials-mode";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

const NEAR = 0;
/** At the other end of the shelf. */
const FAR = VIALS.length - 1;
const itemOf = (vial: number) => VIALS[vial]!.item;

type Setup = Omit<Partial<SimOptions>, "levels" | "save"> & {
  /** What the Save says, where the game shows something else. */
  saved?: Partial<SavedAccount>;
  settings?: Partial<AlchemySettings>;
};

const setUp = ({
  saved,
  // 100 and 3 for level 2, 1,000 and 6 for level 3.
  vials = { [NEAR]: 1, [FAR]: 1 },
  storage = { [itemOf(NEAR)]: 1100, [itemOf(FAR)]: 100 },
  liquids = [50, 50, 50, 50],
  settings,
  ...options
}: Setup = {}) => {
  const levels = { 0: 1 };
  const save = alchemySave({
    levels,
    posts: ["none", "none"],
    vials,
    storage,
    liquids,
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
    vials,
    storage,
    liquids,
    ...options,
  });
  const memory = createAlchemyMemory(undefined, NOW - 10 * MINUTE);
  const run = (more: Partial<typeof sim.deps> = {}) =>
    runVials(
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

describe("what can be paid", () => {
  test("is bought, one click a level, wherever the Vial stands", async () => {
    const game = setUp();
    await game.run();
    expect(game.state.vials).toEqual({ [NEAR]: 3, [FAR]: 2 });
    expect(game.count("raise vial")).toBe(3);
    expect(game.state.storage).toEqual({
      [itemOf(NEAR)]: 0,
      [itemOf(FAR)]: 0,
    });
    expect(game.state.at).toBe("world");
    expect(game.state.clicks).not.toContain("other");
    expect(game.said()).not.toMatch(/warn|error/);
    expect(game.logs.at(-1)).toContain("bought 3 Vial levels");
    // The Save still shows the old levels and amounts.
    await game.run();
    expect(game.count("raise vial")).toBe(3);
  });

  test("goes up to level 13", async () => {
    const game = setUp({
      vials: { [NEAR]: 12 },
      storage: { [itemOf(NEAR)]: 2e9 },
    });
    await game.run();
    expect(game.state.vials[NEAR]).toBe(13);
    expect(game.logs.at(-1)).toContain("every Vial found is at 13");
  });
});

describe("what is left alone", () => {
  test.each<[string, Setup, string]>([
    ["is said", { storage: {} }, "too little of its item"],
    [
      "an amount kept",
      {
        storage: { [itemOf(NEAR)]: 1100 },
        vials: { [NEAR]: 1 },
        settings: { keep: { [itemOf(NEAR)]: 1050 } },
      },
      "too little of its item",
    ],
    [
      "a skipped Vial",
      { vials: { [NEAR]: 1 }, settings: { skippedVials: [NEAR] } },
      "skipped by you",
    ],
    ["too little liquid", { liquids: [2, 2, 2, 2] }, "too little liquid"],
    ["no Vial found", { vials: {} }, "no Vial is found yet"],
  ])("%s, and no input is sent", async (_, setup, why) => {
    const game = setUp(setup);
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.logs).toHaveLength(1);
    expect(game.logs[0]).toContain(why);
  });

  test("another price than was worked out buys nothing there", async () => {
    const game = setUp({
      asksForVial: (vial, amount) => (vial === NEAR ? amount - 10 : amount),
    });
    await game.run();
    expect(game.state.vials).toEqual({ [NEAR]: 1, [FAR]: 2 });
    expect(game.said()).toContain("was worked out. Nothing is bought there");
  });

  test("what the game holds less of is planned anew", async () => {
    const game = setUp({
      vials: { [NEAR]: 1 },
      storage: { [itemOf(NEAR)]: 150 },
      saved: { storage: { [itemOf(NEAR)]: 1100 } },
      settings: { keep: { [itemOf(NEAR)]: 100 } },
    });
    await game.run();
    expect(game.count("raise vial")).toBe(0);
    expect(game.state.storage[itemOf(NEAR)]).toBe(150);
  });

  test("a level the game raised since is not bought twice", async () => {
    const game = setUp({
      vials: { [NEAR]: 2 },
      storage: { [itemOf(NEAR)]: 100 },
      saved: { vials: { [NEAR]: 1 } },
    });
    await game.run();
    expect(game.count("raise vial")).toBe(0);
  });
});

describe("input that does not land", () => {
  test("a lost UPGRADE is sent again, three times at the most", async () => {
    const once = setUp({
      loses: (click, nth) => click === "raise vial" && nth === 1,
    });
    await once.run();
    expect(once.state.vials).toEqual({ [NEAR]: 3, [FAR]: 2 });
    expect(once.count("raise vial")).toBe(4);
    const always = setUp({
      vials: { [NEAR]: 1 },
      loses: (click) => click === "raise vial",
    });
    await always.run();
    expect(always.count("raise vial")).toBe(3);
    expect(always.said()).toContain("nothing was bought after 3 clicks");
  });

  test("a late UPGRADE is never sent twice", async () => {
    const game = setUp({
      vials: { [NEAR]: 1 },
      storage: { [itemOf(NEAR)]: 100 },
      late: (click) => (click === "raise vial" ? 5000 : 0),
    });
    await game.run();
    expect(game.count("raise vial")).toBe(1);
    expect(game.state.vials[NEAR]).toBe(2);
  });

  test("a lost press of the bar opens another Vial or none, and buys nothing", async () => {
    const game = setUp({
      loses: (click, nth) => click.startsWith("bar") && nth === 1,
    });
    await game.run();
    expect(game.state.vials).toEqual({ [NEAR]: 3, [FAR]: 2 });
    const never = setUp({
      vials: { [FAR]: 1 },
      loses: (click) => click.startsWith("bar"),
    });
    await never.run();
    expect(never.count("raise vial")).toBe(0);
    expect(never.said()).toContain("out: its panel does not show");
  });

  test("nothing is bought on the panel of another Vial", async () => {
    const game = setUp({
      vials: { [NEAR]: 1, 1: 1 },
      storage: { [itemOf(NEAR)]: 100 },
      onClick: (click, state) => {
        if (click === `vial ${NEAR}`) {
          state.openVial = { vial: 1, corner: { x: 171, y: 285 } };
        }
      },
      loses: (click) => click === `vial ${NEAR}`,
    });
    await game.run();
    expect(game.count("raise vial")).toBe(0);
    expect(game.said()).toContain("the panel of another Vial shows");
  });

  test.each(["vial", "vial level", "vial price"])(
    "nothing is bought while the read of the %s is covered",
    async (read) => {
      const game = setUp({ covered: (one) => one === read });
      expect((await failure(game.run())).message).toContain("in a row");
      expect(game.count("raise vial")).toBe(0);
      expect(game.state.at).toBe("world");
    }
  );
});

test("a stop at any click sends no more, and the next start ends the job", async () => {
  const whole = setUp({ vials: { [NEAR]: 1 } });
  await whole.run();
  const clicks = whole.state.clicks.length;
  for (let stop = 1; stop <= clicks; stop++) {
    const game = setUp({ vials: { [NEAR]: 1 } });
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
    game.state.openVial = null;
    await game.run();
    expect(game.state.vials[NEAR]).toBe(3);
    expect(game.count("raise vial")).toBe(2);
  }
});

test("after a Game restart it waits for a Save of the new game", async () => {
  const game = setUp();
  game.memory.forgetGame(NOW);
  await game.run();
  expect(game.state.clicks).toEqual([]);
  expect(game.said()).toContain("the game was started");
});
