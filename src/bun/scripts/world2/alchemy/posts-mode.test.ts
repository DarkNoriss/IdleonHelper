// The `posts` mode on a fake Game that answers clicks as the game's code does
// (#701).

import { afterEach, describe, expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import {
  ALCHEMY_DEFAULTS,
  type AlchemySettings,
} from "../../../../shared/alchemy/settings";
import type { AlchemyPost } from "../../../../types/alchemy";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { GROUND_POINTS } from "./alchemy-screen";
import { createAlchemyMemory } from "./memory";
import { answerAlchemy } from "./planning-job";
import { nextStep, runPosts } from "./posts-mode";
import { postKey } from "./posts-screen";
import { alchemySave, type SavedAccount } from "./testing/alchemy-save";
import { createAlchemySim, type SimOptions } from "./testing/alchemy-sim";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

const CAULDRON = (cauldron: number): AlchemyPost => ({
  at: "cauldron",
  cauldron,
});
const LIQUID = (liquid: number): AlchemyPost => ({ at: "liquid", liquid });
const SIGIL = (sigil: number): AlchemyPost => ({ at: "sigil", sigil });

/** All at the top but two: 4 needs the least charge, then 14. */
const TOP = { tier: 4, charge: 0 };
const SIGILS = Array.from({ length: 24 }, () => TOP)
  .with(4, { tier: 0, charge: 500 })
  .with(14, { tier: 0, charge: 1000 });
/** Characters 1 to 4 are the best, one for each cauldron; the first four of the
 *  others fit on Sigil 4 and the rest on 14. */
const PLANNED = [
  CAULDRON(0),
  CAULDRON(1),
  CAULDRON(2),
  CAULDRON(3),
  SIGIL(4),
  SIGIL(4),
  SIGIL(4),
  SIGIL(4),
  SIGIL(14),
];
const START = PLANNED.with(1, SIGIL(20))
  .with(3, "none")
  .with(5, LIQUID(1))
  .with(8, SIGIL(20));

type Setup = Omit<Partial<SimOptions>, "levels" | "save" | "sigils"> & {
  /** What the Save says, where the game shows something else. */
  saved?: Partial<SavedAccount>;
  sigils?: { tier: number; charge: number }[];
  settings?: Partial<AlchemySettings>;
};

const SPENDS = ["brew", "decant", "box"];
/** In no test may a click reach what spends. */
const sims: ReturnType<typeof createAlchemySim>[] = [];
afterEach(() => {
  for (const { state } of sims.splice(0)) {
    expect(state.poured).toEqual([]);
    // Nor may one be sent there and get lost.
    expect(state.clicks.filter((one) => SPENDS.includes(one))).toEqual([]);
  }
});

const setUp = ({
  saved,
  posts = START,
  sigils = SIGILS,
  settings,
  ...options
}: Setup = {}) => {
  const levels = { 0: 1, 35: 1, 70: 1, 105: 1 };
  const save = alchemySave({
    levels,
    posts,
    sigils,
    liquids: [1e9, 1e9, 1e9, 1e9],
    boron: 0,
    isLabBonusOn: !options.isLabBonusOff,
    builtAt: NOW - MINUTE,
    ...saved,
  });
  const alchemy = parseAlchemy(save)!;
  const sim = createAlchemySim({
    save,
    levels,
    left: 0,
    discounts: alchemy.discounts,
    at: "world",
    posts,
    sigils: sigils.map((one) => ({
      ...one,
      opened: [true, true, true, true, true],
    })),
    ...options,
  });
  const memory = createAlchemyMemory(undefined, NOW - 10 * MINUTE);
  sims.push(sim);
  const run = (more: Partial<typeof sim.deps> = {}) =>
    runPosts(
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
    where: () => sim.state.posts.map(postKey),
    count: (click: string) =>
      sim.state.clicks.filter((one) => one === click).length,
    characterClicks: () =>
      sim.state.clicks.filter((one) => one.startsWith("character")),
  };
};
const planned = PLANNED.map(postKey);

const failure = (run: Promise<void>): Promise<Error> =>
  run.then(
    () => new Error("it did not fail"),
    (error: Error) => error
  );

describe("who moves", () => {
  test("those that stand elsewhere than planned, one click each", async () => {
    const game = setUp();
    await game.run();
    expect(game.where()).toEqual(planned);
    expect(game.characterClicks().toSorted()).toEqual([
      "character 1",
      "character 3",
      "character 5",
      "character 8",
    ]);
    expect(game.state.clicks).not.toContain("place");
    expect(game.state.clicks).not.toContain("other");
    expect(game.state.at).toBe("world");
    expect(game.said()).not.toMatch(/warn|error/);
    expect(game.logs.at(-1)).toContain("moved 4 characters");
    expect(game.logs.at(-1)).toContain("character 2 from Peculiar Vial to");
  });

  test("a second start moves nobody and sends no input", async () => {
    const game = setUp();
    await game.run();
    const before = game.state.clicks.length;
    await game.run();
    expect(game.state.clicks.length).toBe(before);
    expect(game.logs.at(-1)).toBe(
      "info: no character moves, and no Sigil can be full yet: every character already works where it would go"
    );
  });

  test("as many to a cauldron as the player sets", async () => {
    const game = setUp({ settings: { perCauldron: 0 } });
    await game.run();
    expect(game.where().join()).not.toContain("cauldron");
  });

  test("a click on a character stands by what the list shows, not by the Save", async () => {
    // The Save has the others elsewhere, and one already stands right.
    const game = setUp({
      saved: { posts: START.with(4, "none").with(0, LIQUID(0)) },
    });
    await game.run();
    expect(game.where()).toEqual(planned);
    expect(game.count("character 0") + game.count("character 4")).toBe(0);
  });

  test("two that stand in each other's full place", async () => {
    // Only Sigil 4 has a next tier, so one of those at cauldron 0 stays.
    const game = setUp({
      posts: PLANNED.with(0, SIGIL(4))
        .with(4, CAULDRON(0))
        .with(5, CAULDRON(0))
        .with(8, SIGIL(4)),
      sigils: SIGILS.with(14, TOP),
    });
    await game.run();
    expect(game.where()[0]).toBe("cauldron 0");
    expect(game.where().slice(4).toSorted()).toEqual([
      "cauldron 0",
      ...Array.from({ length: 4 }, () => "sigil 4"),
    ]);
    expect(game.state.clicks).not.toContain("place");
    expect(game.said()).not.toMatch(/warn|error/);
  });
});

test("a place that is full is left by who has to go, not by who stands nowhere", () => {
  const alchemy = parseAlchemy(
    alchemySave({
      levels: { 0: 1 },
      posts: ["none", SIGIL(4), SIGIL(4), SIGIL(4), SIGIL(4)],
      sigils: SIGILS,
      boron: 0,
      builtAt: NOW,
    })
  )!;
  const step = nextStep(
    {
      alchemy,
      sigilsCharge: true,
      isSigilDue: false,
      plan: {
        state: "todo",
        because: null,
        moves: [
          { character: 0, from: "none", to: SIGIL(4) },
          { character: 1, from: SIGIL(4), to: "none" },
        ],
      },
    },
    new Set(),
    null
  );
  expect(step?.character).toBe(1);
});

describe("the fourth tab", () => {
  const settled = { posts: PLANNED };

  test("is opened for a full Sigil though nobody has to move, until it rose", async () => {
    const full = SIGILS.with(2, { tier: 0, charge: 250 });
    const game = setUp({ ...settled, sigils: full });
    await game.run();
    expect(game.state.sigils[2]!.tier).toBe(1);
    expect(game.characterClicks()).toEqual([]);
    expect(game.logs.at(-1)).toContain("moved 0 characters");
    // It is raised by now, though the Save still shows it full.
    const before = game.state.clicks.length;
    await game.run();
    expect(game.state.clicks.length).toBe(before);
  });

  test("is opened when a Sigil may be full by the time since the Save", async () => {
    const near = SIGILS.with(4, { tier: 0, charge: 699.5 });
    const game = setUp({ ...settled, sigils: near });
    await game.run();
    expect(game.state.clicks).toContain("tab payToWin");
  });

  test("is opened when the Save does not prove lab bonus 12", async () => {
    const game = setUp({ ...settled, saved: { isLabBonusOn: false } });
    await game.run();
    expect(game.state.clicks).toContain("tab payToWin");
    expect(game.where()).toEqual(planned);
    const before = game.state.clicks.length;
    await game.run();
    expect(game.state.clicks.length).toBe(before);
  });

  test("shows that lab bonus 12 is off: nobody goes to a Sigil, and it says why", async () => {
    const game = setUp({
      isLabBonusOff: true,
      posts: START.with(8, LIQUID(0)),
      places: [2, 2, 2, 2, 2, 2, 0, 0],
      saved: { posts: START.with(8, LIQUID(0)), liquids: [1e9, 1e9, -1, -1] },
    });
    await game.run();
    expect(game.state.clicks.filter((one) => one.startsWith("sigil"))).toEqual(
      []
    );
    expect(
      game.where().filter((one) => one.startsWith("cauldron"))
    ).toHaveLength(8);
    expect(game.logs.at(-1)).toContain(
      "lab bonus 12 is off, and no Sigil charges without it"
    );
  });
});

describe("nothing to do or not known: it says why and sends no input", () => {
  test("nobody has to move", async () => {
    const game = setUp({ posts: PLANNED });
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.said()).toContain("no Sigil can be full yet");
  });

  test("the Save does not say where they work", async () => {
    const game = setUp({ saved: { posts: START.map(() => null) } });
    await game.run();
    expect(game.state.clicks).toEqual([]);
    expect(game.said()).toContain("does not say where the characters work");
  });

  test("no Save, and one from before a Game restart", async () => {
    const none = setUp();
    await none.run({
      save: { latest: () => null, waitForNewer: async () => null },
    });
    expect(none.state.clicks).toEqual([]);
    expect(none.said()).toContain("no Save yet");

    const old = setUp();
    old.memory.forgetGame(NOW - 30_000);
    await old.run();
    expect(old.state.clicks).toEqual([]);
    expect(old.said()).toContain("after the game was started");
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
    expect(game.where()).toEqual(planned);
    expect(game.said()).not.toMatch(/warn|error/);
  });

  test.each([900, 2300])("every click %d ms late", async (ms) => {
    const game = setUp({ late: () => ms });
    await game.run();
    expect(game.where()).toEqual(planned);
    // No Sigil and no character is clicked again while the first click is on
    // its way.
    expect(game.count("sigil 4") + game.count("sigil 14")).toBe(2);
    expect(game.characterClicks()).toHaveLength(4);
  });

  test("a click so late that the second one takes the character off again", async () => {
    const game = setUp({
      late: (click, nth) => (click === "character 1" && nth === 1 ? 3600 : 0),
    });
    await game.run();
    // It may land with the next cauldron picked: one works at each all the same.
    expect(game.where().toSorted()).toEqual(planned.toSorted());
  });

  test("two late clicks after the row was read: the last look at the list finds it", async () => {
    const game = setUp({
      late: (click, nth) =>
        click === "character 1" ? (nth === 1 ? 3600 : nth === 2 ? 3000 : 0) : 0,
    });
    await game.run();
    expect(game.where()).toEqual(planned);
  });

  test("a character that never moves is left out, the others move", async () => {
    const game = setUp({ loses: (click) => click === "character 1" });
    await game.run();
    expect(game.count("character 1")).toBe(3);
    expect(game.where()).toEqual(planned.with(1, "sigil 20"));
    expect(game.said()).toContain("its row stays the same after 3 clicks");
    expect(game.logs.at(-1)).toContain("1 character could not be moved");
  });
});

describe("what does not fit or cannot be read", () => {
  test("another Sigil opens than the one clicked: no character is clicked", async () => {
    const game = setUp({
      posts: PLANNED.with(8, SIGIL(20)).with(7, SIGIL(20)),
      onClick: (click, state) => {
        if (click.startsWith("sigil")) {
          state.picked = { at: "sigil", sigil: 9 };
        }
      },
      loses: (click) => click.startsWith("sigil"),
    });
    const error = await failure(game.run());
    expect(error.message).toContain("2 characters in a row");
    expect(game.characterClicks()).toEqual([]);
    expect(game.state.at).toBe("world");
  });

  test.each(["sigil", "cauldron"])(
    "the panel of a %s does not read: no character goes there",
    async (what) => {
      const game = setUp({ covered: (read) => read === what });
      await failure(game.run());
      expect(game.said()).toContain("warn: leave character");
      const off =
        what === "sigil"
          ? ["character 5", "character 8"]
          : ["character 1", "character 3"];
      expect(game.characterClicks().filter((one) => off.includes(one))).toEqual(
        []
      );
      expect(game.state.at).toBe("world");
    }
  );

  test("the panel of a liquid does not read: no character goes there", async () => {
    // Without lab bonus 12 the ninth goes to the first liquid.
    const game = setUp({
      isLabBonusOff: true,
      posts: START.with(8, "none"),
      places: [2, 2, 2, 2, 2, 2, 0, 0],
      saved: { liquids: [1e9, 1e9, -1, -1] },
      covered: (read) => read === "liquid",
    });
    await failure(game.run());
    expect(game.state.clicks).toContain("liquid 0");
    expect(game.count("character 8")).toBe(0);
    expect(game.said()).toContain("warn: leave character 9 out");
  });

  test("numbers that fly over the titles, with each click lost once", async () => {
    for (let every = 2; every <= 7; every++) {
      let looks = 0;
      const game = setUp({
        // To cauldron 0, then to 2, whose point lies on the BREW of 0.
        posts: PLANNED.with(0, SIGIL(20)).with(2, "none"),
        loses: (click, nth) =>
          nth === 1 && !["codex", "quick ref", "alchemy"].includes(click),
        covered: (read) =>
          ["cauldron", "liquid", "sigil"].includes(read) &&
          ++looks % every === 0,
      });
      // Whether it gets there or not: `afterEach` looks at what was reached.
      await failure(game.run());
      expect(game.state.clicks).not.toContain("place");
      expect(game.state.clicks).toContain("cauldron 0");
    }
  });

  test("a panel that opens after the last look: the click is held back", async () => {
    let held = 0;
    // The click goes out right after the fifth look: nothing can see later.
    for (let late = 1; late <= 4; late++) {
      const game = setUp({ posts: PLANNED.with(2, "none") });
      const { readSlots, click } = game.deps.game;
      let looks = 0;
      await failure(
        game.run({
          game: {
            ...game.deps.game,
            click: async (...args) => {
              looks = 0;
              await click(...args);
            },
            readSlots: async (request, ...more) => {
              const read = await readSlots(request, ...more);
              const isLook = request.positions.length === GROUND_POINTS.length;
              if (isLook && ++looks === late && game.state.picked === null) {
                game.state.picked = { at: "cauldron", cauldron: 0 };
              }
              return read;
            },
          },
        })
      );
      held += game.said().includes("which was not sent") ? 1 : 0;
      expect(game.state.poured).toEqual([]);
    }
    expect(held).toBeGreaterThan(0);
  });

  test("a click whose result does not read is not left out of what it says", async () => {
    const game = setUp({
      covered: (read, { clicks }) =>
        read === "list" && clicks.at(-1) === "character 1",
    });
    await game.run();
    expect(game.said()).toContain("what its click did does not read");
    expect(game.count("character 1")).toBe(1);
    expect(game.where()).toEqual(planned);
    expect(game.logs.at(-1)).toContain("moved 4 characters");
  });

  test("two places held by characters whose rows do not read: the others move", async () => {
    // By the Save, 1 and 3 work at cauldrons 1 and 3.
    const posts = START.with(3, CAULDRON(3));
    const game = setUp({
      posts: posts.with(0, CAULDRON(1)).with(2, SIGIL(4)),
      saved: { posts },
      places: [2, 1, 2, 2, 2, 2, 2, 2],
      unreadRows: [0, 2],
    });
    await game.run();
    expect(game.where()[1]).toBe("sigil 20");
    expect(game.where()[5]).toBe("liquid 1");
    expect(game.where()[8]).toBe("sigil 14");
    expect(game.logs.at(-1)).toContain("2 characters could not be moved");
  });

  test("Sigils 16 to 18 are not clicked while a daily gift waits", async () => {
    const sigils = SIGILS.with(14, TOP).with(16, { tier: 0, charge: 1000 });
    const posts = PLANNED.with(8, SIGIL(20));
    const free = setUp({ posts, sigils });
    await free.run();
    expect(free.where()[8]).toBe("sigil 16");

    const game = setUp({ posts, sigils, hasGiftBar: true });
    const error = await failure(game.run());
    expect(error.message).toContain("daily gift bar");
    expect(game.count("sigil 16")).toBe(0);
    expect(game.state.at).toBe("world");
  });

  test("a row that does not read: that one stays, it says so, and the next start moves it", async () => {
    const unreadRows = [8];
    const game = setUp({ unreadRows });
    await game.run();
    expect(game.said()).toContain(
      "character 9 is left alone: its row does not read"
    );
    expect(game.logs.at(-1)).toContain(
      "1 character stayed, as the list does not read there"
    );
    expect(game.where()).toEqual(planned.with(8, "sigil 20"));
    unreadRows.length = 0;
    await game.run();
    expect(game.where()).toEqual(planned);
  });

  test("no row reads: nobody moves, and the next start moves them", async () => {
    const unreadRows = START.map((_, character) => character);
    const game = setUp({ unreadRows });
    await game.run();
    expect(game.characterClicks()).toEqual([]);
    expect(game.logs.at(-1)).toContain("9 characters stayed");
    unreadRows.length = 0;
    await game.run();
    expect(game.where()).toEqual(planned);
  });

  test("it says where the list differs from the Save", async () => {
    const game = setUp({ saved: { posts: START.with(4, "none") } });
    await game.run();
    expect(game.said()).toContain("the list has character 5 at");
  });

  test("the list does not read: it ends, and nobody moved", async () => {
    const game = setUp({ covered: (read) => read === "list" });
    const error = await failure(game.run());
    expect(error.message).toContain("the list of characters does not read");
    expect(game.characterClicks()).toEqual([]);
    expect(game.state.at).toBe("world");
  });

  test("a character the list does not show is left alone", async () => {
    const game = setUp({ missing: [8] });
    await game.run();
    expect(game.said()).toContain("character 9 is left alone");
    expect(game.count("character 8")).toBe(0);
    expect(game.where()).toEqual(planned.with(8, "sigil 20"));
  });

  test("the panel of a Sigil that lies over the next one is closed first", async () => {
    // Sigil 4's panel lies over 20, where the plan has no one.
    const game = setUp({
      posts: PLANNED.with(4, LIQUID(1)).with(8, LIQUID(1)),
      sigils: SIGILS.with(14, TOP).with(6, { tier: 0, charge: 2450 }),
    });
    await game.run();
    expect(game.state.clicks).not.toContain("place");
    expect(game.state.clicks).not.toContain("panel");
    expect(game.said()).not.toMatch(/warn|error/);
  });
});

describe("a Run that ends early", () => {
  test("stopped after any click: no more input, and the next start moves the rest", async () => {
    let stopped = 0;
    for (let after = 1; after <= 30; after++) {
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
      expect(game.where()).toEqual(planned);
      expect(game.said()).not.toContain("error");
    }
    expect(stopped).toBeGreaterThan(15);
  });

  test("Frozen Frames: no more input than it takes to tell", async () => {
    const game = setUp({
      isFrozen: ({ clicks }) => clicks.some((one) => one === "character 1"),
    });
    const error = await failure(game.run());
    expect(error.name).toBe("FrozenFrames");
    // Frozen Frames are told after three inputs that changed nothing.
    expect(game.characterClicks().length).toBeLessThanOrEqual(3);
    expect(game.state.at).toBe("alchemy");
  });
});
