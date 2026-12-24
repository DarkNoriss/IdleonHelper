import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { parseResearch } from "../../../../parsers/research";
import { savedAccountOf } from "../../../../shared/research/saved-account";
import type { RawJson } from "../../../../types/raw-json";
import type { ResearchBuy } from "../../../../types/scripts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { runBuys } from "./buy";
import { type BuySimOptions, createBuySim } from "./testing/buy-sim";
import { seeWayHome } from "./testing/game-sim";

const { account: ACCOUNT } = savedAccountOf(parseResearch(sampleSave)!)!;

type Research = number[][];

const saveOf = (
  levels: readonly number[],
  map: number,
  change: (research: Research) => void = () => {}
): RawJson => {
  const research = JSON.parse(sampleSave.data.Research) as Research;
  research[0] = [...levels];
  change(research);
  return {
    ...sampleSave,
    data: {
      ...sampleSave.data,
      Research: JSON.stringify(research),
      CurrentMap_2: map,
    },
  } as unknown as RawJson;
};

const sim = (options: Partial<BuySimOptions> = {}) =>
  createBuySim({ account: ACCOUNT, points: 11, save: saveOf, ...options });

/** What the Sample Save's 11 points go to first: I10 to 1, L9 to 2, then
 *  J6 from 1 to 3. */
const LIST: ResearchBuy[] = [
  { square: 48, level: 1 },
  { square: 71, level: 2 },
  { square: 129, level: 2 },
  { square: 129, level: 3 },
];

/** The squares whose level is not the Sample Save's, with their level. */
const changed = ({ state }: ReturnType<typeof sim>): Record<number, number> =>
  Object.fromEntries(
    state.levels.flatMap((level, square) =>
      level === ACCOUNT.squares[square]!.level ? [] : [[square, level]]
    )
  );

const warnings = ({ logs }: ReturnType<typeof sim>) =>
  logs.filter((line) => !line.startsWith("info"));

describe("a Run", () => {
  test("buys the list in its order and brings the character back", async () => {
    const run = sim();
    await runBuys(run.deps, LIST);
    expect(run.state.upgraded).toEqual([48, 71, 129, 129]);
    expect(changed(run)).toEqual({ 48: 1, 71: 2, 129: 3 });
    expect(run.state.points).toBe(7);
    expect(run.character).toMatchObject({
      map: 251,
      auto: "on",
      teleportedTo: [300, 251],
    });
    expect(run.state.open).toBe(false);
    expect(warnings(run)).toEqual([]);
    expect(run.logs.join("\n")).toContain("bought 4 of the 4 levels");
  });

  test("walks to the desk when the character arrives far from it", async () => {
    const run = sim({ map: 301, stepsToDesk: 3 });
    await runBuys(run.deps, LIST);
    expect(changed(run)).toEqual({ 48: 1, 71: 2, 129: 3 });
    expect(run.character).toMatchObject({
      map: 301,
      auto: "on",
      teleportedTo: [300, 301],
    });
  });

  test("buys nothing and comes back when no walk shows the desk", async () => {
    const run = sim({ map: 301, stepsToDesk: 100 });
    await expect(runBuys(run.deps, LIST)).rejects.toThrow("not in view");
    expect(run.state.upgraded).toEqual([]);
    const steps = run
      .input()
      .filter((call) => JSON.stringify(call).includes('"holdTime":1000'));
    expect(steps).toHaveLength(10);
    expect(run.character).toMatchObject({ map: 301, auto: "on" });
  });

  test("with an old Save waits for new game data, not for the old one again", async () => {
    const run = sim();
    const old = run.deps.save.latest()!;
    run.character.map = 300;
    const comes = [
      // Built again from the same game data, as for a companion update.
      { save: structuredClone(old.save) },
      { save: saveOf(run.state.levels, 251), fromCache: true },
      { save: saveOf(run.state.levels, 300) },
    ];
    run.deps.save.waitForNewer = async () => {
      await run.deps.wait(60_000);
      const now = run.deps.now();
      const next = comes.shift();
      return next === undefined
        ? null
        : { ...old, lastUpdated: now, receivedAt: now, ...next };
    };
    await runBuys(run.deps, LIST);
    expect(comes).toEqual([]);
    expect(run.logs.join("\n")).toContain("bought 4 of the 4 levels");
    expect(run.character).toMatchObject({ map: 300, teleportedTo: [] });
  });

  test("buys a square that the buy before it opened", async () => {
    // N4 has no bought neighbour until M4 has a level.
    const levels = ACCOUNT.squares.map(({ level }, square) =>
      [172, 173].includes(square) ? 0 : level
    );
    const run = sim({
      account: {
        ...ACCOUNT,
        squares: levels.map((level) => ({ level, shape: null })),
      },
    });
    await runBuys(run.deps, [
      { square: 172, level: 1 },
      { square: 173, level: 1 },
    ]);
    expect(run.state.upgraded).toEqual([172, 173]);
    expect(run.state.points).toBe(9);
  });

  test("buys nothing outside the list, however many points there are", async () => {
    const run = sim({ points: 40 });
    await runBuys(run.deps, LIST.slice(0, 2));
    expect(run.state.upgraded).toEqual([48, 71]);
    expect(run.state.points).toBe(38);
  });

  test("ends with the reason when the points run out", async () => {
    const run = sim({ points: 1 });
    await runBuys(run.deps, LIST);
    expect(run.state.upgraded).toEqual([48]);
    expect(run.logs.join("\n")).toContain(
      "no Research Point is left for L9 Powered Down Research to 2"
    );
    expect(run.logs.join("\n")).toContain("bought 1 of the 4 levels");
    expect(run.character.map).toBe(251);
  });

  test("passes over a level bought already: a second press buys nothing", async () => {
    const run = sim();
    await runBuys(run.deps, LIST.slice(0, 2));
    // The last Save is from before the first Run.
    await runBuys(run.deps, LIST.slice(0, 3));
    expect(run.state.upgraded).toEqual([48, 71, 129]);
    expect(changed(run)).toEqual({ 48: 1, 71: 2, 129: 2 });
    expect(run.logs.join("\n")).toContain(
      "L9 Powered Down Research to 2 is bought already"
    );
  });

  test("counts the points of a Research level that comes meanwhile", async () => {
    const run = sim({
      onCall: (op, state) => {
        if (op === "click" && state.upgraded.length === 1) {
          state.points += state.level === 68 ? 1 : 0;
          state.level = 69;
        }
      },
    });
    await runBuys(run.deps, LIST);
    expect(run.state.upgraded).toEqual([48, 71, 129, 129]);
    expect(run.state.points).toBe(8);
  });

  test("counts the points that a level of Pts Every Ten gives", async () => {
    const levels = ACCOUNT.squares.map(({ level }, square) =>
      square === 50 ? 0 : level
    );
    const run = sim({
      account: {
        ...ACCOUNT,
        squares: levels.map((level) => ({ level, shape: null })),
      },
    });
    await runBuys(run.deps, [{ square: 50, level: 1 }]);
    expect(run.state.upgraded).toEqual([50]);
    expect(run.state.points).toBe(16);
    expect(run.logs.join("\n")).toContain("bought 1 of the 1 levels");
  });

  test("opens the screen again after a buy that gives a Lens", async () => {
    const levels = ACCOUNT.squares.map(({ level }, square) =>
      square === 91 ? 1 : level
    );
    const run = sim({
      account: {
        ...ACCOUNT,
        squares: levels.map((level) => ({ level, shape: null })),
      },
    });
    await runBuys(run.deps, [
      { square: 91, level: 2 },
      { square: 48, level: 1 },
    ]);
    expect(run.state.upgraded).toEqual([91, 48]);
    expect(run.logs.join("\n")).toContain("bought 2 of the 2 levels");
  });
});

describe("a click the game loses", () => {
  test("on UPGRADE is sent once more, after the screen said it did nothing", async () => {
    const run = sim({ upgrades: ["lost"] });
    await runBuys(run.deps, LIST);
    expect(run.state.upgraded).toEqual([48, 48, 71, 129, 129]);
    expect(changed(run)).toEqual({ 48: 1, 71: 2, 129: 3 });
    expect(run.state.points).toBe(7);
    expect(warnings(run)).toHaveLength(1);
  });

  test("on UPGRADE twice stops the buying", async () => {
    const run = sim({ upgrades: ["lost", "lost"] });
    await expect(runBuys(run.deps, LIST)).rejects.toThrow(
      "took none of 2 clicks on UPGRADE for I10 Materials Science to 1"
    );
    expect(run.state.upgraded).toEqual([48, 48]);
    expect(run.character).toMatchObject({ map: 251, auto: "on" });
  });

  test("on a square never lets UPGRADE be clicked with another selected", async () => {
    for (let lost = 0; lost < 8; lost++) {
      const run = sim({ lostSelects: [lost] });
      await runBuys(run.deps, LIST);
      expect(run.state.upgraded).toEqual([48, 71, 129, 129]);
    }
  });
});

test("a screen that shows a click late never makes a level bought twice", async () => {
  // Frames stand still for a while from the click on UPGRADE on.
  for (let reads = 1; reads < 150; reads++) {
    let left = reads;
    const run = sim({
      onCall: (op, state) => {
        if (op === "readText" && state.upgraded.length === 1) {
          state.frozen = left-- > 0;
        }
      },
    });
    await runBuys(run.deps, LIST).catch(() => {});
    expect([48, 71, 129, 129].slice(0, run.state.upgraded.length)).toEqual(
      run.state.upgraded as number[]
    );
    expect(run.state.points).toBe(11 - run.state.upgraded.length);
  }
});

describe("the buying stops", () => {
  test.each([
    ["keeps-point", "11 Research Points became 11 where 10 were expected"],
    ["takes-two", "11 Research Points became 9 where 10 were expected"],
  ] as const)("when UPGRADE %s, and says so", async (outcome, words) => {
    const run = sim({ upgrades: [outcome] });
    await expect(runBuys(run.deps, LIST)).rejects.toThrow(words);
    expect(run.state.upgraded).toEqual([48]);
    expect(run.character).toMatchObject({ map: 251, auto: "on" });
    expect(run.logs.join("\n")).toContain("bought 1 of the 4 levels");
    expect(run.logs.join("\n")).not.toContain("was bought is not known");
  });

  test("before any buy when the square on screen has another name", async () => {
    const run = sim();
    run.state.names.set(48, "SomethingNew");
    await expect(runBuys(run.deps, LIST)).rejects.toThrow(
      "the panel should say Materials Science, and reads SomethingNew"
    );
    expect(run.state.upgraded).toEqual([]);
    expect(run.character.map).toBe(251);
  });

  test("before any buy when the level on screen is not the one before", async () => {
    const run = sim();
    await expect(
      runBuys(run.deps, [{ square: 129, level: 3 }])
    ).rejects.toThrow("J6 is at level 1, so level 3 is not its next");
    expect(run.state.upgraded).toEqual([]);
  });

  test("before any buy when fewer points are left than by the Save", async () => {
    // Without 30 of the levels bought, the Save has points left.
    let freed = 30;
    const levels = ACCOUNT.squares.map(({ level }, square) => {
      const less = square === 48 || square === 71 ? 0 : Math.min(level, freed);
      freed -= less;
      return level - less;
    });
    const account = {
      ...ACCOUNT,
      squares: levels.map((level) => ({ level, shape: null })),
    };
    const run = sim({ account, points: 5 });
    await expect(runBuys(run.deps, [{ square: 71, level: 2 }])).rejects.toThrow(
      "some were spent since"
    );
    expect(run.state.upgraded).toEqual([]);
  });

  test("with no more UPGRADE while the Frame stays byte-identical", async () => {
    const run = sim({
      onCall: (op, state) => {
        state.frozen ||= op === "click" && state.upgraded.length === 1;
      },
    });
    await expect(runBuys(run.deps, LIST)).rejects.toThrow("byte-identical");
    expect(run.state.upgraded).toEqual([48]);
    expect(run.logs.join("\n")).toContain("was bought is not known");
    // Frozen Frames take no more input, the way home included.
    expect(run.character).toMatchObject({ map: 300, auto: "off" });
  });
});

describe("a stop", () => {
  test("at any call to the game ends the Run at once, with the levels bought right", async () => {
    for (let at = 0; at < 60; at++) {
      let seen = 0;
      const run = sim({
        onCall: (op) => {
          if (op === "click" && seen++ === at) {
            throw new OperationCancelledError();
          }
        },
      });
      const way = seeWayHome(run.deps);
      const ended = await runBuys(run.deps, LIST).then(
        () => "done",
        (error: unknown) => error
      );
      if (run.character.map !== 251 || run.character.auto !== "on") {
        expect(way).toMatchObject({
          left: [{ map: 251, end: 251, auto: "on" }],
          isBack: false,
        });
      }
      if (ended === "done") {
        expect(way.isBack).toBe(true);
        expect(at).toBeGreaterThan(10);
        return;
      }
      expect(ended).toBeInstanceOf(OperationCancelledError);
      expect(seen).toBe(at + 1);
      expect([48, 71, 129, 129].slice(0, run.state.upgraded.length)).toEqual(
        run.state.upgraded as number[]
      );
    }
    throw new Error("the Run never got to its end");
  });
});

describe("no input at all", () => {
  const quiet = async (
    run: ReturnType<typeof sim>,
    list: readonly ResearchBuy[],
    words: string
  ) => {
    await runBuys(run.deps, list);
    expect(run.logs.at(-1)).toContain(words);
    expect(run.input()).toEqual([]);
  };

  test("with an empty list", () => quiet(sim(), [], "the list is empty"));

  test("when every level is bought by the last Save", () =>
    quiet(sim(), [{ square: 129, level: 1 }], "is bought already"));

  test("before the first Lens lies on an Observation", () => {
    const account = {
      ...ACCOUNT,
      squares: ACCOUNT.squares.map((square) => ({ ...square, level: 0 })),
    };
    const save: BuySimOptions["save"] = (levels, map) =>
      saveOf(levels, map, (research) => {
        research[5] = research[5]!.map((value, i) =>
          i % 4 === 2 ? -1 : value
        );
      });
    return quiet(
      sim({ account, save }),
      [{ square: 110, level: 1 }],
      "no Lens lies on an Observation yet"
    );
  });

  test.each([
    [[{ square: 0, level: 1 }], "square 0 is none this app knows"],
    [[{ square: 129, level: 5 }], "level 5 of J6 does not follow"],
    [
      [
        { square: 129, level: 2 },
        { square: 129, level: 4 },
      ],
      "level 4 of J6 does not follow",
    ],
    [undefined, "it is no list"],
  ] as const)("with a list no plan makes: %j", async (list, words) => {
    const run = sim();
    await expect(
      runBuys(run.deps, list as unknown as ResearchBuy[])
    ).rejects.toThrow(words);
    expect(run.input()).toEqual([]);
  });
});
