// The `prisma` mode on a fake Game that answers clicks as the game's code does
// (#703). A Prisma bubble cannot be undone: what no other may be made of is
// looked at on every way through.

import { describe, expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import { BUBBLES } from "../../../../shared/alchemy/bubbles";
import { DEFAULT_PRISMA_ORDER } from "../../../../shared/alchemy/prisma-order";
import { ALCHEMY_DEFAULTS } from "../../../../shared/alchemy/settings";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { createAlchemyMemory } from "./memory";
import { answerAlchemy } from "./planning-job";
import { runPrisma } from "./prisma-mode";
import { alchemySave, type SavedAccount } from "./testing/alchemy-save";
import { createAlchemySim, type SimOptions } from "./testing/alchemy-sim";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

const [FIRST, SECOND, THIRD] = DEFAULT_PRISMA_ORDER as [number, number, number];
const ACTIVE = BUBBLES.find(({ active }) => active)!.flatIndex;
const OFF_LIST = BUBBLES.find(
  ({ active, flatIndex }) =>
    !(active || DEFAULT_PRISMA_ORDER.includes(flatIndex))
)!.flatIndex;

type Setup = Omit<Partial<SimOptions>, "levels" | "save"> & {
  levels?: Record<number, number>;
  /** What the Save says, where the game shows something else. */
  saved?: Partial<SavedAccount>;
  named?: number[];
};

const setUp = ({
  saved,
  levels = Object.fromEntries(Array.from({ length: 140 }, (_, i) => [i, 5])),
  fragments = 25,
  prismatic = [],
  named = [FIRST, SECOND],
  ...options
}: Setup = {}) => {
  const save = alchemySave({
    levels,
    fragments,
    prismatic,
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
    fragments,
    prismatic,
    ...options,
  });
  const memory = createAlchemyMemory(undefined, NOW - 10 * MINUTE);
  const run = (more: Partial<typeof sim.deps> = {}) =>
    runPrisma(
      {
        ...sim.deps,
        ...more,
        memory,
        plan: async (request) => answerAlchemy(request),
      },
      ALCHEMY_DEFAULTS,
      named
    );
  return {
    ...sim,
    memory,
    run,
    said: () => sim.logs.join("\n"),
    uses: () => sim.state.clicks.filter((one) => one.startsWith("use")),
  };
};

const failure = (run: Promise<void>): Promise<Error> =>
  run.then(
    () => new Error("it did not fail"),
    (error: Error) => error
  );

describe("the Bubbles the page named", () => {
  test("are made, one click each", async () => {
    const game = setUp();
    await game.run();
    expect(game.state.prismatic).toEqual([FIRST, SECOND]);
    expect(game.uses()).toEqual([`use ${FIRST}`, `use ${SECOND}`]);
    expect(game.state.fragments).toBe(5);
    expect(game.state.at).toBe("world");
    expect(game.said()).not.toMatch(/warn|error/);
    expect(game.logs.at(-1)).toContain("made 2 Prisma bubbles (Laaarrrryyyy");
    expect(game.state.upgraded).toEqual([]);
    expect(game.state.bought).toEqual([]);
    // The Save still shows neither, and 25 fragments.
    await game.run();
    expect(game.uses()).toHaveLength(2);
  });

  test("are the only ones, also when the order names others by now", async () => {
    const game = setUp({ named: [THIRD] });
    await game.run();
    expect(game.state.prismatic).toEqual([THIRD]);
  });

  test("are passed over when prismatic by the Save or by the game", async () => {
    const bySave = setUp({ prismatic: [FIRST] });
    await bySave.run();
    expect(bySave.uses()).toEqual([`use ${SECOND}`]);
    const byGame = setUp({ prismatic: [FIRST], saved: { prismatic: [] } });
    await byGame.run();
    expect(byGame.uses()).toEqual([`use ${SECOND}`]);
    expect(byGame.said()).toContain("is passed over");
  });

  test("are refused when active, off the list, not found or none", async () => {
    const refused = setUp({ named: [ACTIVE, OFF_LIST, 139, 9999] });
    await refused.run();
    expect(refused.state.clicks).toEqual([]);
    expect(refused.said()).toContain("an active Bubble cannot be");
    expect(refused.said()).toContain("not in the Prisma order");
    const notFound = setUp({ levels: { 0: 1 }, named: [FIRST] });
    await notFound.run();
    expect(notFound.state.clicks).toEqual([]);
    expect(notFound.said()).toContain("not found yet");
    const none = setUp({ named: [] });
    await none.run();
    expect(none.state.clicks).toEqual([]);
    expect(none.said()).toContain("the page named none");
  });

  test("need 10 fragments each, by the Save and in the game", async () => {
    const bySave = setUp({ fragments: 9 });
    await bySave.run();
    expect(bySave.state.clicks).toEqual([]);
    expect(bySave.said()).toContain("at 9 of 10 fragments");
    const byGame = setUp({ fragments: 12, saved: { fragments: 25 } });
    await byGame.run();
    expect(byGame.uses()).toEqual([`use ${FIRST}`]);
    expect(byGame.logs.at(-1)).toContain("the game shows 2 of 10 fragments");
  });
});

describe("in doubt nothing is sent again", () => {
  test("after a lost click the job ends and says to look", async () => {
    const game = setUp({ loses: (click) => click.startsWith("use") });
    await game.run();
    expect(game.uses()).toEqual([`use ${FIRST}`]);
    expect(game.logs.at(-1)).toContain("look in the game whether Laaarrrryyyy");
    expect(game.state.at).toBe("world");
  });

  test("a late click is waited for", async () => {
    const game = setUp({
      late: (click) => (click.startsWith("use") ? 3000 : 0),
    });
    await game.run();
    expect(game.state.prismatic).toEqual([FIRST, SECOND]);
    expect(game.uses()).toHaveLength(2);
  });

  test("one that comes far too late makes no other Bubble", async () => {
    const game = setUp({
      late: (click) => (click.startsWith("use") ? 5000 : 0),
    });
    await game.run();
    expect(game.uses()).toEqual([`use ${FIRST}`]);
    expect(game.said()).toContain("look in the game whether");
  });

  test.each(["coin", "fragments", "panel", "button"])(
    "nothing is sent while the read of the %s is covered",
    async (read) => {
      const game = setUp({ covered: (one) => one === read });
      await game.run();
      expect(game.uses()).toEqual([]);
      expect(game.state.prismatic).toEqual([]);
      expect(game.said()).toContain("made 0 Prisma bubbles");
    }
  );

  test("what is covered after the click ends the job", async () => {
    const game = setUp({
      covered: (one, state) =>
        one === "coin" && state.clicks.some((click) => click.startsWith("use")),
    });
    await game.run();
    expect(game.uses()).toHaveLength(1);
    expect(game.said()).toContain("look in the game whether");
  });

  test("nothing is sent on the panel of another Bubble", async () => {
    const game = setUp({
      onClick: (click, state) => {
        if (click === `bubble ${FIRST}`) {
          state.open = SECOND;
        }
      },
      loses: (click) => click === `bubble ${FIRST}`,
    });
    await game.run();
    expect(game.uses()).toEqual([]);
  });
});

test("a stop at any click makes no other, and the next start ends the job", async () => {
  const whole = setUp();
  await whole.run();
  const clicks = whole.state.clicks.length;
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
    if (error instanceof OperationCancelledError) {
      expect(game.state.clicks.length).toBeLessThanOrEqual(stop + 1);
    } else {
      expect(stop).toBe(clicks);
    }
    expect(game.said()).toMatch(/made \d Prisma bubble/);
    game.state.at = "world";
    game.state.open = null;
    await game.run();
    expect(game.state.prismatic).toEqual([FIRST, SECOND]);
    expect(game.uses()).toHaveLength(2);
  }
});

test("after a Game restart it waits for a Save of the new game", async () => {
  const game = setUp();
  game.memory.forgetGame(NOW);
  await game.run();
  expect(game.state.clicks).toEqual([]);
  expect(game.said()).toContain("the game was started");
});
