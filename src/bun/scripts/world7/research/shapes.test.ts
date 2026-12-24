import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { parseResearch } from "../../../../parsers/research";
import { expPerHour } from "../../../../shared/research/rules";
import { savedAccountOf } from "../../../../shared/research/saved-account";
import { playSteps, type ShapeGrid } from "../../../../shared/research/shapes";
import {
  KNOWN_BONUSES,
  MULTIPLIER,
} from "../../../../shared/research/testing/known-account";
import type { RawJson } from "../../../../types/raw-json";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import { runShapes } from "./shapes";
import { seeWayHome } from "./testing/game-sim";
import { createShapeSim, type ShapeSimOptions } from "./testing/shape-sim";

const RESEARCH = parseResearch(sampleSave)!;
const { account: ACCOUNT, character: CHARACTER } = savedAccountOf(RESEARCH)!;
/** What the game has: the parsed bonuses by the known account's own numbers, so
 *  that one the parser loses is seen, and those the Save does not show. */
const GAME = {
  ...ACCOUNT,
  bonuses: {
    ...ACCOUNT.bonuses,
    stickers: KNOWN_BONUSES.stickers,
    crowns: KNOWN_BONUSES.crowns,
    button0: KNOWN_BONUSES.button0,
  },
};
/** `MULTIPLIER` as a Run measures it: with the Button in the other factors. */
const MEASURED = {
  ...MULTIPLIER,
  otherFactors:
    (MULTIPLIER.otherFactors * expPerHour(GAME, MULTIPLIER).value) /
    expPerHour(
      { ...GAME, bonuses: { ...GAME.bonuses, button0: 0 } },
      MULTIPLIER
    ).value,
};
const HOME = RESEARCH.shapes.slice(0, 4);
const MICROSQUARE = 2;

const saveOf = (
  { squares, shapes }: ShapeGrid,
  map: number,
  change: (research: number[][]) => void = () => {}
): RawJson => {
  const research = JSON.parse(sampleSave.data.Research) as number[][];
  research[1] = squares.map(({ shape }) => shape ?? -1);
  for (const [i, { x, y, angle }] of shapes.entries()) {
    research[6]!.splice(4 * i, 3, x, y, angle);
  }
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

const sim = (options: Partial<ShapeSimOptions> = {}) => {
  const made = createShapeSim({
    account: GAME,
    shapes: HOME,
    outside: MULTIPLIER,
    save: saveOf,
    ...options,
  });
  // The first Run knows no rate, so it asks for one Save before it moves.
  made.saves.push(60_000);
  return made;
};

/** The microsquare was moved off its two squares, and the Save shows it. */
const MOVED = playSteps({ squares: ACCOUNT.squares, shapes: HOME }, [
  { shape: MICROSQUARE, to: { x: 456, y: 235 }, passes: 4 },
]);
const moved = (options: Partial<ShapeSimOptions> = {}) =>
  sim({
    account: { ...GAME, squares: MOVED.squares },
    shapes: MOVED.shapes,
    ...options,
  });
/** The Additive part is known, so the first drag is the planned one. */
const known = (options: Partial<ShapeSimOptions> = {}) => {
  const run = moved(options);
  run.memory.measured(CHARACTER, MEASURED, 0);
  return run;
};

const OWNERS = ACCOUNT.squares.map(({ shape }) => shape);
const warnings = ({ logs }: ReturnType<typeof sim>) =>
  logs.filter((line) => line.startsWith("warn"));
const places = (shapes: ShapeGrid["shapes"]) =>
  shapes.map(({ x, y }) => ({ x, y }));
const names = (shapes: ShapeGrid["shapes"]) =>
  shapes.map(({ x, y }) => `${x},${y}`);

// Every shape goes, and the circle shares squares with the hexagon.
const GIVEN = [
  { x: 60, y: 60, angle: 0 },
  { x: 200, y: 200, angle: 0 },
  { x: 500, y: 60, angle: 0 },
  { x: 240, y: 230, angle: 0 },
];

describe("a Run", () => {
  test("measures the Additive part with a shape that goes away and back", async () => {
    const run = sim();
    await runShapes(run.deps);
    expect(run.where()).toEqual(names(HOME));
    expect(run.owners()).toEqual(OWNERS);
    expect(run.drags()).toHaveLength(2);
    expect(run.memory.outside(CHARACTER)!.otherAdditive).toBeCloseTo(
      MULTIPLIER.otherAdditive,
      1
    );
    expect(run.character).toMatchObject({
      map: 251,
      auto: "on",
      teleportedTo: [300, 251],
    });
    expect(run.state.open).toBe(false);
    expect(warnings(run)).toEqual([]);
    expect(run.logs.at(-1)).toContain("Green Microsquare 1, 1");
  });

  test("measures it once, and then goes nowhere", async () => {
    const run = sim();
    await runShapes(run.deps);
    await runShapes(run.deps);
    expect(run.character.teleportedTo).toHaveLength(2);
    expect(run.logs.at(-1)).toContain("every Grid shape is where the plan");
  });

  test("puts a shape where the plan wants it", async () => {
    const run = known();
    await runShapes(run.deps);
    expect(run.drags()).toHaveLength(1);
    expect(run.owners()).toEqual(OWNERS);
    expect(warnings(run)).toEqual([]);
  });

  test("never presses the grid outside the shapes mode", async () => {
    const run = known({ lostAdjusts: 1 });
    await runShapes(run.deps);
    expect(run.owners()).toEqual(OWNERS);
    expect(run.state.squaresPressed).toBe(0);

    const closed = known({ lostAdjusts: 9 });
    await expect(runShapes(closed.deps)).rejects.toThrow("ADJUST SHAPES");
    expect(closed.drags()).toEqual([]);
    expect(closed.state.squaresPressed).toBe(0);
    expect(closed.character).toMatchObject({ map: 251, auto: "on" });
  });

  test("moves nothing before a Save written after it began", async () => {
    const run = known();
    run.saves.length = 0;
    await expect(runShapes(run.deps)).rejects.toThrow("no newer Save");
    expect(run.drags()).toEqual([]);
    expect(run.character.map).toBe(251);
  });

  test("ends with the reason when no Grid shape is owned", async () => {
    const run = sim({
      account: {
        ...GAME,
        squares: ACCOUNT.squares.map((square) => ({ ...square, shape: null })),
      },
      save: (grid, map) => {
        const save = saveOf(grid, map);
        const levels = [...(save.data.Lv0_2 as unknown as number[])];
        levels[20] = 10;
        return {
          ...save,
          data: { ...save.data, Lv0_2: levels },
        } as unknown as RawJson;
      },
    });
    await runShapes(run.deps);
    expect(run.logs.at(-1)).toContain("no Grid shape is owned yet");
    expect(run.character.teleportedTo).toEqual([]);
  });

  test("moves by the Save alone when the rate is 1e9 or more", async () => {
    const run = moved({
      outside: { ...MULTIPLIER, otherFactors: MULTIPLIER.otherFactors * 1e4 },
    });
    run.saves.push(...Array.from({ length: 6 }, () => 60_000));
    await runShapes(run.deps);
    expect(run.owners()).toEqual(OWNERS);
    expect(run.logs.join()).toContain("wait for a Save that shows them");
    expect(run.memory.outside(CHARACTER)).toBeNull();
    // Nothing is measured by a number that is not there.
    expect(run.drags()).toHaveLength(1);
    await runShapes(run.deps);
    expect(run.character.teleportedTo).toHaveLength(2);
  });
});

describe("a layout given for the live check", () => {
  test("is played as it is, and back, whatever the game does in between", async () => {
    for (const passesBefore of [false, true]) {
      const run = sim({ given: places(GIVEN), passesBefore });
      await runShapes(run.deps);
      expect(run.where()).toEqual(names(GIVEN));
      const away = run.owners();
      expect(away).not.toEqual(OWNERS);
      run.saves.push(60_000);
      await run.deps.save.waitForNewer(0, { timeoutMs: 60_000 });
      await runShapes({ ...run.deps, given: places(HOME) });
      expect(run.where()).toEqual(names(HOME));
      expect(warnings(run)).toEqual([]);
    }
  });

  test("is refused by name when it cannot be played", async () => {
    const run = sim({ given: [{ x: 1, y: 1 }] });
    await runShapes(run.deps);
    expect(run.logs.at(-1)).toContain("the layout given cannot be played");
    expect(run.character.teleportedTo).toEqual([]);
  });
});

test("the rate is predicted for a shape that leaves the square of the crowns", async () => {
  // Square 68 is multiplied by the Rat King crowns, and raises the Stickers.
  const run = known({
    account: GAME,
    shapes: HOME,
    given: places(HOME).map((place, i) =>
      i === 1 ? { x: 281, y: 98 } : place
    ),
  });
  await runShapes(run.deps);
  expect(OWNERS[68]).toBe(1);
  expect(run.owners()[68]).toBeNull();
  expect(warnings(run)).toEqual([]);
  expect(run.logs.at(-1)).toContain("Blue Circle 1");
});

describe("a drag the game does not play as sent", () => {
  test("is sent again when nothing moved", async () => {
    const run = known({ drags: ["lost"] });
    await runShapes(run.deps);
    expect(run.owners()).toEqual(OWNERS);
    expect(run.drags()).toHaveLength(2);
    expect(warnings(run).join()).toContain("the drag did nothing");
  });

  test("goes on from where it left the shape", async () => {
    const run = known({ drags: ["short", "lost"] });
    await runShapes(run.deps);
    expect(run.owners()).toEqual(OWNERS);
    expect(run.drags()).toHaveLength(3);
    expect(warnings(run).join()).toMatch(
      /ended beside it.*read Located at \d+, \d+/
    );
  });

  test("three times makes it plan again from a newer Save, once", async () => {
    const run = known({ drags: ["lost", "lost", "lost"] });
    run.saves.push(60_000);
    await runShapes(run.deps);
    expect(run.owners()).toEqual(OWNERS);
    expect(run.logs.join()).toContain("3 drags did not bring it there");
    expect(run.logs.join()).toContain("plan again");
  });

  test("six times ends the Run by name, with the character back", async () => {
    const run = known({ drags: Array.from({ length: 6 }, () => "lost") });
    run.saves.push(60_000);
    await expect(runShapes(run.deps)).rejects.toThrow("3 drags did not bring");
    expect(run.character).toMatchObject({ map: 251, auto: "on" });
  });

  test("with no Save after it leaves the Grid shapes as they are", async () => {
    const run = known({ drags: ["lost", "lost", "lost"] });
    await expect(runShapes(run.deps)).rejects.toThrow("no newer Save came");
    expect(run.drags()).toHaveLength(3);
    expect(run.character.map).toBe(251);
  });
});

describe("a rate that is not the predicted one", () => {
  test("is pressed for again, and the Run says how often", async () => {
    const run = known({ given: places(GIVEN), weakPresses: 1 });
    await runShapes(run.deps);
    expect(run.where()).toEqual(names(GIVEN));
    expect(warnings(run).join()).toMatch(
      /predicted [\d,]+, read [\d,]+\): press it again/
    );
    expect(run.logs.at(-1)).toMatch(/Purple Diamond 2;/);
  });

  test("is taken from the screen when the Save shows the moves", async () => {
    const run = known();
    const { drag } = run.deps.game;
    // Something doubles the multiplier in the middle of the move.
    run.deps.game.drag = async (...args) => {
      run.state.outside = {
        ...MULTIPLIER,
        otherFactors: MULTIPLIER.otherFactors * 2,
      };
      return drag(...args);
    };
    run.saves.push(60_000);
    await runShapes(run.deps);
    expect(run.logs.join()).toContain("after 3 presses");
    expect(run.logs.join()).toMatch(/predicted [\d,]+, read [\d,]+/);
    expect(run.logs.join()).toContain("the formula is off");
    expect(run.owners()).toEqual(OWNERS);
    expect(run.memory.outside(CHARACTER)).toBeNull();
    expect(run.character.map).toBe(251);
  });
});

describe("a screen that does not say what it should", () => {
  test("is no Frozen Frame when the panel does not read", async () => {
    const run = known();
    const { drag, readText } = run.deps.game;
    let isHidden = false;
    run.deps.game.drag = async (...args) => {
      isHidden = run.drags().length === 0;
      return drag(...args);
    };
    run.deps.game.readText = async (request, o) =>
      isHidden && [425, 441, 443].includes(request.region.y)
        ? { text: "", places: [], frame: "one" }
        : readText(request, o);
    run.saves.push(60_000);
    await runShapes(run.deps);
    expect(run.logs.join()).toContain("does not say where it lies");
    expect(run.owners()).toEqual(OWNERS);
    expect(run.character).toMatchObject({ map: 251, auto: "on" });
  });

  test("a press the game loses is sent again", async () => {
    // The squares of the microsquare were just bought: a press where it lies.
    const run = sim({
      account: {
        ...GAME,
        squares: ACCOUNT.squares.map((square) =>
          square.shape === MICROSQUARE ? { ...square, shape: null } : square
        ),
      },
      given: places(HOME),
      lostPresses: 1,
    });
    run.memory.measured(CHARACTER, MEASURED, 0);
    await runShapes(run.deps);
    expect(run.drags()).toEqual([]);
    expect(run.owners()).toEqual(OWNERS);
    expect(run.logs.join()).toContain("press it again");
    expect(run.logs.at(-1)).toContain("Green Microsquare 2");
  });
});

test("an Insight level gained while the screen is open does not blur what is measured", async () => {
  let gained = 0;
  const run = sim({
    save: (grid, map) =>
      saveOf(grid, map, (research) => {
        research[4]![1]! += gained;
      }),
  });
  const { waitForNewer } = run.deps.save;
  run.deps.save.waitForNewer = async (...args) => {
    gained = 1;
    const { account } = run.state;
    run.state.account = {
      ...account,
      observations: ACCOUNT.observations.map((one, i) =>
        i === 1 ? { ...one, insightLevel: one.insightLevel + 1 } : one
      ),
    };
    return waitForNewer(...args);
  };
  await runShapes(run.deps);
  expect(run.memory.outside(CHARACTER)!.otherAdditive).toBeCloseTo(
    MULTIPLIER.otherAdditive,
    1
  );
});

test("a Grid shape that has no square still counts as owned", async () => {
  const aside = playSteps({ squares: ACCOUNT.squares, shapes: HOME }, [
    { shape: 3, to: { x: 396, y: 320 }, passes: 4 },
  ]);
  expect(aside.squares.some(({ shape }) => shape === 3)).toBe(false);
  const run = sim({
    account: { ...GAME, squares: aside.squares },
    shapes: aside.shapes,
    given: places(HOME),
  });
  await runShapes(run.deps);
  expect(run.where()).toEqual(names(HOME));
});

describe("a character that arrives far from the desk", () => {
  test("walks to it", async () => {
    const run = sim({ map: 301, stepsToDesk: 3 });
    await runShapes(run.deps);
    expect(run.where()).toEqual(names(HOME));
    expect(run.drags()).toHaveLength(2);
    expect(run.character).toMatchObject({
      map: 301,
      auto: "on",
      teleportedTo: [300, 301],
    });
  });

  test("moves nothing and comes back when no walk shows it", async () => {
    const run = sim({ map: 301, stepsToDesk: 100 });
    await expect(runShapes(run.deps)).rejects.toThrow("not in view");
    expect(run.drags()).toEqual([]);
    expect(run.character).toMatchObject({ map: 301, auto: "on" });
  });
});

describe("an old Save", () => {
  test("that is received again does not count as a newer one", async () => {
    for (const again of [
      (now: number) => ({ receivedAt: now }),
      (now: number) => ({ receivedAt: now, lastUpdated: now, fromCache: true }),
      // Built again from the same game data, as for a companion update.
      (now: number, { save }: SaveSnapshot) => ({
        receivedAt: now,
        lastUpdated: now,
        save: structuredClone(save),
      }),
    ]) {
      const run = sim();
      run.saves.length = 0;
      const old = run.deps.save.latest()!;
      let handed = false;
      const { waitForNewer } = run.deps.save;
      run.deps.save.waitForNewer = async (after, options) => {
        if (handed) {
          return waitForNewer(after, options);
        }
        handed = true;
        await run.deps.wait(60_000);
        return { ...old, ...again(run.deps.now(), old) };
      };
      await expect(runShapes(run.deps)).rejects.toThrow("no newer Save");
      expect(run.drags()).toEqual([]);
    }
  });

  test("that is built again between two Runs does not show the moves", async () => {
    const run = known();
    await runShapes(run.deps);
    const put = run.where();
    const sent = run.drags().length;
    expect(sent).toBeGreaterThan(0);
    const old = run.deps.save.latest()!;
    await run.deps.wait(60_000);
    const now = run.deps.now();
    run.deps.save.latest = () => ({
      ...old,
      save: structuredClone(old.save),
      lastUpdated: now,
      receivedAt: now,
    });
    await runShapes(run.deps);
    expect(run.where()).toEqual(put);
    expect(run.drags()).toHaveLength(sent);
    expect(run.logs.at(-1)).toContain("every Grid shape is where the plan");
  });
});

test("the Additive part is measured again when the multiplier has moved", async () => {
  const run = sim();
  await runShapes(run.deps);
  run.state.outside = {
    ...MULTIPLIER,
    otherAdditive: MULTIPLIER.otherAdditive * 3,
  };
  await run.deps.wait(61 * 60_000);
  run.saves.push(60_000, 60_000);
  await run.deps.save.waitForNewer(0, { timeoutMs: 60_000 });
  await runShapes(run.deps);
  expect(run.drags()).toHaveLength(4);
  expect(run.memory.outside(CHARACTER)!.otherAdditive).toBeCloseTo(
    MULTIPLIER.otherAdditive * 3,
    0
  );
});

const OWN_MAP = {
  character: CHARACTER,
  map: 251,
  end: 251,
  auto: "on" as const,
};

describe("a stop", () => {
  test("acts at once, and the next Run goes on from there", async () => {
    let sent = 0;
    const run = sim({
      onCall: (op) => {
        if (op === "drag" && ++sent === 2) {
          throw new OperationCancelledError();
        }
      },
    });
    const way = seeWayHome(run.deps);
    await expect(runShapes(run.deps)).rejects.toThrow(OperationCancelledError);
    expect(way).toEqual({ left: [OWN_MAP], isBack: false });
    expect(run.state.open).toBe(true);
    expect(run.logs.join()).toContain("stopped with the character on");
    expect(run.logs.join()).toContain("1 moves of the plan are left");
    expect(run.where()).not.toEqual(names(HOME));

    run.saves.push(60_000, 60_000);
    await runShapes(run.deps);
    expect(way.isBack).toBe(true);
    expect(run.where()).toEqual(names(HOME));
    expect(run.owners()).toEqual(OWNERS);
  });
});

test("byte-identical Frames after a move the Save shows are a Frozen Frame", async () => {
  const run = known({ drags: ["frozen"] });
  run.saves.push(60_000);
  await expect(runShapes(run.deps)).rejects.toThrow(FrozenFrames);
});
