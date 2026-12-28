import { beforeAll, describe, expect, test } from "bun:test";
import { touchSets } from "../../../../shared/research/shape-places";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import type { WorkEnd } from "../../define-script";
import { runResearchAuto } from "./auto";
import { createAutoMemory } from "./auto-memory";
import { createBuyMemory } from "./buy-memory";
import { createLensMemory } from "./lens-memory";
import { createTripMemory } from "./memory";
import { createShapeMemory } from "./shape-memory";
import { ACCOUNT, CHARACTER, createAutoSim, MEDIUM } from "./testing/auto-sim";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

type Sim = ReturnType<typeof createAutoSim>;

/** A Save a minute whenever one is waited for. The planners are the real ones,
 *  so the account is one they plan fast (#653). */
const sim = (options: Parameters<typeof createAutoSim>[0] = {}): Sim => {
  const run = createAutoSim({
    account: MEDIUM.account,
    shapes: options.account ? undefined : MEDIUM.shapes,
    ...options,
  });
  run.saves.push(...Array<number>(20).fill(MINUTE));
  return run;
};
const waitOf = async (run: Sim): Promise<number> => {
  const { nextRunAt } = await runResearchAuto(run.deps);
  return nextRunAt - run.deps.now();
};
const workOf = async (run: Sim): Promise<WorkEnd> =>
  (await runResearchAuto(run.deps)).work;
const failed = (why: string, mayTryAgain = true): WorkEnd => ({
  kind: "failed",
  why: expect.stringContaining(why),
  mayTryAgain,
});
const jobsPlayed = ({ logs }: Sim): string[] =>
  logs.flatMap((line) =>
    / go to Seaweed Street/.test(line)
      ? ["trip"]
      : / bought \S+ .* to \d+: /.test(line)
        ? ["buy"]
        : / every Lens is in its place/.test(line)
          ? ["lenses"]
          : / every Grid shape is in its place/.test(line)
            ? ["shapes"]
            : []
  );

// The shape planner's table of places is made once for a thread: without this
// the first test that plans pays for it.
beforeAll(() => {
  for (const [shape, { angle }] of MEDIUM.shapes.entries()) {
    touchSets(shape, angle);
  }
});

describe("a Research Cycle", () => {
  test("does every job that is due, in order, and ends in the town with AUTO off", async () => {
    const run = sim({
      map: 305,
      missing: [MEDIUM.missing],
      rolls: 3,
      points: 2,
    });
    run.deps.game.sessionLocked = async () => false;
    await runResearchAuto(run.deps);
    expect(jobsPlayed(run)).toEqual(["trip", "buy", "buy", "lenses", "shapes"]);
    expect(run.character).toMatchObject({
      map: 300,
      auto: "off",
      rolled: Array(3).fill(MEDIUM.missing),
      teleportedTo: [304, 303, 300],
    });
    expect(run.points()).toBe(0);
    expect(run.summaries).toHaveLength(1);
    expect(run.summaries[0]).toMatchObject({
      rollsUsed: 3,
      found: [],
      bought: [
        { square: 48, level: 1 },
        { square: 71, level: 2 },
      ],
      lensesMoved: 11,
      shapesMoved: 3,
      ended: "done",
      why: null,
      isLocked: false,
      rollsLeft: 3,
      saved: { character: CHARACTER, account: { level: ACCOUNT.level } },
    });
    const [{ rateBefore, rateAfter, outside, multiplier }] = run.summaries as [
      (typeof run.summaries)[0],
    ];
    expect(rateAfter!).toBeLessThan(rateBefore!);
    expect(multiplier).toBeGreaterThan(0);
    expect(outside!.otherAdditive).toBeGreaterThan(0);
    // Lower on purpose, and the page says since when.
    expect(run.auto.state()!.investment).toMatchObject({ perHour: rateBefore });
  });

  test("leaves nothing to do: the next Run sends no input", async () => {
    const run = sim({ points: 2 });
    await runResearchAuto(run.deps);
    for (const wait of [0, HOUR]) {
      if (wait > 0) {
        await run.later(wait);
      }
      const sent = run.input().length;
      const lines = run.logs.length;
      const next = await waitOf(run);
      expect(run.input()).toHaveLength(sent);
      expect(run.logs.slice(lines)).toEqual([
        expect.stringMatching(
          /^info: nothing due: .*no Observation|every open/
        ),
      ]);
      expect(next).toBeGreaterThanOrEqual(MINUTE);
      expect(next).toBeLessThanOrEqual(HOUR);
      expect(run.summaries).toHaveLength(1);
    }
  });

  test("plans once before the character moves, and again only for what changed", async () => {
    const run = sim({ points: 0 });
    let plansBefore = -1;
    const { clickWhenSeen } = run.deps.game;
    run.deps.game.clickWhenSeen = async (...args) => {
      plansBefore = plansBefore < 0 ? run.plans.length : plansBefore;
      return clickWhenSeen(...args);
    };
    await runResearchAuto(run.deps);
    expect(plansBefore).toBe(1);
    // The Save was old, and the Additive part got known.
    expect(run.plans).toHaveLength(2);
    await run.later(25 * HOUR);
    await runResearchAuto(run.deps);
    // The rate is as it was, and nothing was bought or found.
    expect(run.plans).toHaveLength(3);
  });

  test("a find is planned with at once", async () => {
    const run = sim({
      map: 305,
      missing: [MEDIUM.missing],
      rolls: 2,
      outcomes: ["find"],
    });
    await runResearchAuto(run.deps);
    expect(run.summaries[0]).toMatchObject({
      found: [MEDIUM.missing],
      rollsUsed: 1,
    });
    expect(run.plans.at(-1)!.account.observations[MEDIUM.missing]!.found).toBe(
      true
    );
  });

  test("a find on the last roll is looked for in the next Save", async () => {
    const run = sim({
      map: 305,
      missing: [MEDIUM.missing],
      rolls: 1,
      outcomes: ["find"],
      switches: { buy: false, lenses: false, shapes: false },
    });
    expect(await waitOf(run)).toBeLessThanOrEqual(6 * MINUTE);
  });
});

describe("after a restart of the app", () => {
  test("it plans again and repeats no buy and no roll", async () => {
    const run = sim({
      map: 305,
      missing: [MEDIUM.missing],
      rolls: 2,
      points: 2,
    });
    await runResearchAuto(run.deps);
    await run.later(MINUTE);
    const { bought, drags } = run.state;
    const count = bought.length;
    run.deps.memories = {
      trips: createTripMemory(),
      buys: createBuyMemory(),
      lenses: createLensMemory(),
      shapes: createShapeMemory(),
    };
    run.deps.auto = createAutoMemory();
    run.deps.sessionId = "another";
    const plans = run.plans.length;
    await runResearchAuto(run.deps);
    expect(run.plans.length).toBeGreaterThan(plans);
    expect(run.state.bought).toHaveLength(count);
    expect(run.character.rolled).toHaveLength(2);
    // Only the Grid shape that measures the Additive part goes and comes back.
    expect(run.state.drags - drags).toBeLessThanOrEqual(3);
    expect(run.summaries[1]).toMatchObject({ lensesMoved: 0, ended: "done" });
  });

  test("a Save from the cache is not acted on", async () => {
    const run = sim({ points: 2 });
    const latest = run.deps.save.latest()!;
    run.deps.save.latest = () => ({ ...latest, fromCache: true });
    expect(await waitOf(run)).toBe(MINUTE);
    expect(run.input()).toEqual([]);
  });
});

describe("a job that fails", () => {
  test("a trip that goes wrong does not stop the layout", async () => {
    const run = sim({
      map: 305,
      missing: [MEDIUM.missing],
      rolls: 3,
      points: 0,
      outcomes: Array<"lost">(9).fill("lost"),
    });
    expect(await waitOf(run)).toBe(5 * MINUTE);
    expect(jobsPlayed(run)).toEqual(["trip", "lenses", "shapes"]);
    expect(run.summaries[0]).toMatchObject({ ended: "failed" });
    expect(run.summaries[0]!.why).toContain("Observation trip");
    expect(run.character).toMatchObject({ map: 300, auto: "off" });
  });

  test("buys that do not go through do not stop the layout", async () => {
    const run = sim({ points: 2 });
    run.state.upgradeSticks = true;
    await runResearchAuto(run.deps);
    expect(jobsPlayed(run)).toEqual(["lenses", "shapes"]);
    expect(run.summaries[0]!.why).toContain("Grid squares");
  });

  test("a Lens job that failed is not a day's plan: the next Run does it", async () => {
    const run = sim({ points: 0 });
    run.state.lensesStick = true;
    expect(await workOf(run)).toEqual(failed("Lenses: "));
    expect(run.auto.lastRuns(CHARACTER)).toMatchObject({
      plan: null,
      settled: {},
    });
    run.state.lensesStick = false;
    run.saves.push(...Array<number>(20).fill(MINUTE));
    await run.later(MINUTE);
    await runResearchAuto(run.deps);
    expect(run.summaries.at(-1)).toMatchObject({ ended: "done" });
    expect(run.summaries.at(-1)!.lensesMoved).toBeGreaterThan(0);
  });

  test("a Lens job that fails again after the longest wait is held for a day", async () => {
    const run = sim({ points: 0, switches: { shapes: false } });
    run.state.lensesStick = true;
    const look = async () => {
      run.saves.push(...Array<number>(20).fill(MINUTE));
      const sent = run.input().length;
      const { nextRunAt } = await runResearchAuto(run.deps);
      const wait = nextRunAt - run.deps.now();
      return { minutes: wait / MINUTE, isIdle: run.input().length === sent };
    };
    const waits = [];
    for (let runs = 0; runs < 6; runs++) {
      const { minutes, isIdle } = await look();
      expect(isIdle).toBe(false);
      waits.push(minutes);
      await run.later(minutes * MINUTE);
    }
    expect(waits.slice(0, 5)).toEqual([5, 10, 20, 40, 60]);
    expect(run.logs.join("\n")).toContain("held for a day");
    const heldAt = run.deps.now();
    for (let hours = 0; hours < 20; hours++) {
      const { isIdle, minutes } = await look();
      expect(isIdle).toBe(true);
      expect(minutes).toBeLessThanOrEqual(60);
      await run.later(HOUR);
    }

    // A Lens that comes off its Observation is news before the day is over.
    const loose = run.state.lenses[0]!;
    const { observation } = loose;
    Object.assign(loose, { observation: null, x: 800, y: 320 });
    await run.later(MINUTE);
    expect(await look()).toEqual({ isIdle: false, minutes: 5 });
    Object.assign(loose, { observation });

    // And the day's end is a new start for it.
    expect(run.deps.now() - heldAt).toBeLessThan(24 * HOUR);
  });

  test("a Lens job that is held for a day is tried again after it", async () => {
    const run = sim({ points: 0, switches: { shapes: false } });
    run.state.lensesStick = true;
    for (let runs = 0; runs < 6; runs++) {
      run.saves.push(...Array<number>(20).fill(MINUTE));
      await run.later((await waitOf(run)) || MINUTE);
    }
    run.state.lensesStick = false;
    await run.later(24 * HOUR);
    run.saves.push(...Array<number>(20).fill(MINUTE));
    await runResearchAuto(run.deps);
    expect(run.summaries.at(-1)).toMatchObject({ ended: "done" });
    expect(run.summaries.at(-1)!.lensesMoved).toBeGreaterThan(0);
  });

  test("a lower rate that the plan wants is said to be on purpose", async () => {
    const run = sim({ points: 0 });
    await runResearchAuto(run.deps);
    const { rateBefore, investment } = run.summaries[0]!;
    expect(investment).toMatchObject({ perHour: rateBefore });
    const [line] = run.logs.filter((one) =>
      one.includes("every Lens is in its place")
    );
    expect(line).toContain(`${rateBefore!.toLocaleString("en-US")} before`);
    expect(line).toContain("Lower on purpose");
    expect(line).toContain("Insight");
  });

  test("Lenses that do not move do not stop the Grid shapes", async () => {
    const run = sim({ points: 0 });
    run.state.lensesStick = true;
    await runResearchAuto(run.deps);
    expect(run.summaries[0]).toMatchObject({ lensesMoved: 0 });
    expect(run.summaries[0]!.shapesMoved).toBeGreaterThan(0);
    expect(run.character).toMatchObject({ map: 300, auto: "off" });
  });

  test("comes back after 5 minutes, doubling to 60, and at 5 again after a good Run", async () => {
    const run = sim();
    run.state.deskIsGone = true;
    const waits = [];
    for (let runs = 0; runs < 6; runs++) {
      waits.push((await waitOf(run)) / MINUTE);
      expect(run.character).toMatchObject({ map: 300, auto: "off" });
    }
    expect(waits).toEqual([5, 10, 20, 40, 60, 60]);
    run.state.deskIsGone = false;
    await runResearchAuto(run.deps);
    expect(run.summaries.at(-1)).toMatchObject({ ended: "done" });
    run.deps.auto.begin("session");
    expect(run.auto.waitAfter("failed")).toBe(5);
  });
});

describe("a Research screen that Escape does not close", () => {
  test("is opened anew after the Save wait, and closed at the end", async () => {
    const run = sim({ points: 2 });
    run.state.ignoresEscape = true;
    await runResearchAuto(run.deps);
    expect(run.logs.join("\n")).toContain("wait for a newer Save");
    expect(run.logs.join("\n")).not.toContain("walk left");
    expect(run.summaries[0]).toMatchObject({ ended: "done", why: null });
    expect(run.state.open).toBe(false);
  });

  test("is not left open by a Cycle that fails", async () => {
    const run = sim({ points: 0, map: 300 });
    run.state.ignoresEscape = true;
    // No Save comes to say where everything is.
    run.saves.length = 0;
    await runResearchAuto(run.deps);
    expect(run.summaries[0]).toMatchObject({ ended: "failed" });
    expect(run.state.open).toBe(false);
  });

  test("is closed by the Run after Frozen Frames", async () => {
    const run = sim({ points: 0, map: 300 });
    run.state.ignoresEscape = true;
    const { drag } = run.deps.game;
    run.deps.game.drag = async () => {
      run.deps.game.drag = drag;
      throw new FrozenFrames("nothing changes");
    };
    await runResearchAuto(run.deps);
    expect(run.state.open).toBe(true);
    await run.later(MINUTE);
    await runResearchAuto(run.deps);
    expect(run.summaries.at(-1)).toMatchObject({ ended: "done" });
    expect(run.state.open).toBe(false);
  });
});

/** The layout is as the plan wants it, and only the look at the Research Points
 *  that the Save does not explain takes the character to the desk. */
const onlyPointsToSee = (): Sim => {
  const run = sim({ points: 0 });
  const { plan } = run.deps;
  run.deps.plan = async (input) => {
    const made = await plan(input);
    return {
      ...made,
      invest: { ...made.invest, moves: 0 },
      shapes: { ...made.shapes, moves: [] },
    };
  };
  return run;
};

describe("a plan with nothing to move", () => {
  test("does not count for the day when the Cycle fails, and the next Run does the work at the desk", async () => {
    const run = onlyPointsToSee();
    const saves = run.saves.splice(0);
    await runResearchAuto(run.deps);
    expect(run.summaries[0]).toMatchObject({ ended: "failed" });
    expect(run.auto.state()!.lastRuns?.plan ?? null).toBeNull();

    run.saves.push(...saves);
    await run.later(5 * MINUTE);
    await runResearchAuto(run.deps);
    expect(run.summaries[1]).toMatchObject({ ended: "done" });
    expect(run.summaries[1]!.outside).not.toBeNull();
    expect(run.auto.state()!.lastRuns!.plan).not.toBeNull();

    await run.later(HOUR);
    const sent = run.input().length;
    await runResearchAuto(run.deps);
    expect(run.input()).toHaveLength(sent);
  });

  test("sends nobody back to the desk when only the measuring move failed", async () => {
    const run = onlyPointsToSee();
    run.deps.game.drag = async () => {};
    await runResearchAuto(run.deps);
    expect(run.summaries[0]!.why).toContain("Grid shapes");
    await run.later(5 * MINUTE);
    const sent = run.input().length;
    await runResearchAuto(run.deps);
    expect(run.input()).toHaveLength(sent);
    expect(run.auto.state()!.lastRuns!.plan).not.toBeNull();
  });
});

test("points the Save has and the screen does not are looked for once", async () => {
  const run = sim({
    points: 0,
    account: {
      level: 10,
      squares: ACCOUNT.squares.map(() => ({ level: 0, shape: null })),
      lenses: [{ kind: "magnifyingGlass", observation: 0 }],
    },
    switches: { lenses: false, shapes: false },
  });
  await runResearchAuto(run.deps);
  expect(run.input().length).toBeGreaterThan(0);
  for (let hours = 0; hours < 3; hours++) {
    await run.later(HOUR);
    const sent = run.input().length;
    await runResearchAuto(run.deps);
    expect(run.input()).toHaveLength(sent);
  }
  expect(run.state.bought).toEqual([]);
});

test("a trip brings a layout planned less than a day ago with it", async () => {
  const run = sim({ map: 305, missing: [MEDIUM.missing], rolls: 0, points: 0 });
  await runResearchAuto(run.deps);
  const { lastRuns } = run.auto.state()!;
  await run.later(20 * HOUR);
  run.character.rolls = 1;
  await run.later(MINUTE);
  await runResearchAuto(run.deps);
  expect(run.character.rolled).toEqual([MEDIUM.missing]);
  expect(run.auto.state()!.lastRuns!.plan!.at).toBeGreaterThan(
    lastRuns!.plan!.at
  );
});

test("the one-use Lenses end an investment also before the first start", () => {
  const investment = { since: 1, perHour: 5 };
  const kept = () => new Map([[CHARACTER, investment]]);
  const memory = createAutoMemory(() => {}, kept);
  memory.endInvestment(CHARACTER);
  memory.begin("one");
  expect(memory.state()!.investment).toBeNull();
  const other = createAutoMemory(() => {}, kept);
  other.begin("one");
  expect(other.state()!.investment).toEqual(investment);
});

test("an investment is the character's own", () => {
  const memory = createAutoMemory();
  memory.begin("one");
  memory.plays(1);
  memory.sawRates(1, { before: 40_000_000, after: 16_000_000 }, 7);
  const own = { since: 7, perHour: 40_000_000 };
  expect(memory.state()!.investment).toEqual(own);

  // Another character with a higher rate ends nothing, and has its own.
  memory.plays(2);
  expect(memory.state()!.investment).toBeNull();
  memory.sawRates(2, { before: 90_000_000, after: null }, 8);
  memory.sawRates(2, { before: 90_000_000, after: 50_000_000 }, 9);
  expect(memory.state()!.investment).toEqual({ since: 9, perHour: 90_000_000 });
  memory.endInvestment(2);
  expect(memory.state()!.investment).toBeNull();

  memory.plays(1);
  expect(memory.state()!.investment).toEqual(own);
  memory.begin("two");
  expect(memory.state()!.investment).toEqual(own);
  memory.sawRates(1, { before: 41_000_000, after: null }, 10);
  expect(memory.state()!.investment).toBeNull();
});

describe("the switches", () => {
  test("Lenses left to the player stay, and the shapes are planned for them", async () => {
    const run = sim({ points: 0, switches: { lenses: false } });
    const where = run.where();
    await runResearchAuto(run.deps);
    expect(run.where()).toEqual(where);
    expect(run.plans[0]!.leftToPlayer).toEqual({ lenses: true, shapes: false });
    expect(run.summaries[0]).toMatchObject({ lensesMoved: 0 });
  });

  test("Grid shapes left to the player are not moved, not even to measure", async () => {
    const run = sim({ points: 0, switches: { shapes: false } });
    const { shapes } = run.state.grid;
    await runResearchAuto(run.deps);
    expect(run.state.grid.shapes).toEqual(shapes);
    expect(run.summaries[0]!.lensesMoved).toBeGreaterThan(0);
  });

  test("all off, nothing is done", async () => {
    const run = sim({
      map: 305,
      missing: [MEDIUM.missing],
      rolls: 3,
      points: 2,
      switches: {
        observations: false,
        buy: false,
        lenses: false,
        shapes: false,
      },
    });
    await runResearchAuto(run.deps);
    expect(run.input()).toEqual([]);
    expect(run.logs.join()).toContain("you do this");
  });
});

describe("a rate that is more than 1% off the formula", () => {
  test("stops layout changes until Research Auto is started again", async () => {
    const run = sim({ points: 0 });
    run.state.offOnceMoved = 1.05;
    await runResearchAuto(run.deps);
    const { formulaOff } = run.auto.state()!;
    expect(formulaOff!.read / formulaOff!.predicted).toBeCloseTo(1.05, 2);
    expect(run.summaries[0]!.shapesMoved).toBe(0);
    expect(run.summaries[0]!.formulaOff).toEqual(formulaOff);
    const { drags } = run.state;
    await run.later(25 * HOUR);
    await runResearchAuto(run.deps);
    expect(run.state.drags).toBe(drags);
    expect(run.logs.at(-1)).toContain("until Research Auto is started again");

    run.deps.sessionId = "started again";
    await runResearchAuto(run.deps);
    expect(run.auto.state()!.formulaOff).toBeNull();
    expect(run.state.drags).toBeGreaterThan(drags);
  });

  test("in the middle of a Lens plan leaves the Lens job undone", async () => {
    const run = sim({ points: 0, switches: { shapes: false } });
    // The plan's Lenses, with two kinds on full Observations in each other's
    // place: one of them waits on the clipboard, and then the rate is off.
    await runResearchAuto(run.deps);
    const { lenses } = run.state;
    const glass = lenses.findIndex(({ kind }) => kind === "magnifyingGlass");
    const other = lenses.findIndex(({ kind }) => kind === "kaleidoscope");
    const [a, b] = [lenses[glass]!.observation, lenses[other]!.observation];
    lenses[glass]!.observation = b;
    lenses[other]!.observation = a;
    let wasParked = false;
    Object.defineProperty(run.state, "offOnceMoved", {
      get: () => {
        wasParked ||= run.state.lenses.some((one) => one.observation === null);
        return wasParked ? 1.05 : 1;
      },
    });
    await run.later(25 * HOUR);
    await runResearchAuto(run.deps);
    expect(wasParked).toBe(true);
    expect(run.auto.state()!.formulaOff).not.toBeNull();
    expect(run.state.lenses.every((one) => one.observation !== null)).toBe(
      true
    );
    expect(run.logs.join("\n")).toContain("the Lens plan is not finished");
  });

  test("one under 1% does not", async () => {
    const run = sim({ points: 0 });
    run.state.offOnceMoved = 1.005;
    await runResearchAuto(run.deps);
    expect(run.auto.state()!.formulaOff).toBeNull();
  });
});

test("a new account places its first Lens before it buys, square 110 first", async () => {
  const run = sim({
    points: 12,
    account: {
      level: 10,
      squares: ACCOUNT.squares.map(() => ({ level: 0, shape: null })),
      lenses: [{ kind: "magnifyingGlass", observation: null }],
    },
  });
  await runResearchAuto(run.deps);
  const [first, ...rest] = jobsPlayed(run);
  expect(first).toBe("lenses");
  expect(rest.slice(0, 2)).toEqual(["buy", "buy"]);
  expect(run.state.bought[0]).toBe(110);
});

describe("a Research Cycle that ends where it is", () => {
  const breaking = (error: () => Error) => {
    const run = sim({ points: 0 });
    const { drag } = run.deps.game;
    run.deps.game.drag = async () => {
      run.deps.game.drag = drag;
      throw error();
    };
    return run;
  };

  test("after Frozen Frames it looks again in a minute, and works on from the town", async () => {
    const run = breaking(() => new FrozenFrames("nothing changes"));
    expect(await waitOf(run)).toBe(MINUTE);
    expect(run.character).toMatchObject({ map: 300, auto: "off" });
    expect(run.summaries[0]).toMatchObject({ ended: "frozen" });
    await run.later(MINUTE);
    await runResearchAuto(run.deps);
    expect(run.summaries.at(-1)).toMatchObject({ ended: "done" });
    expect(run.character.teleportedTo).toEqual([300]);
  });

  test("a stop sends nothing more", async () => {
    const run = breaking(() => new OperationCancelledError());
    await expect(runResearchAuto(run.deps)).rejects.toThrow(
      OperationCancelledError
    );
    expect(run.character).toMatchObject({ map: 300, auto: "off" });
    expect(run.summaries[0]).toMatchObject({ ended: "stopped" });
    expect(run.auto.state()).toMatchObject({ running: null });
  });
});

test("what the last Runs left is dropped when another character is active", () => {
  const memory = createAutoMemory();
  memory.begin("one");
  memory.planned(1, {
    at: 5,
    basis: {
      level: 1,
      squares: [],
      lenses: 1,
      loose: 0,
      shapes: 0,
      found: [],
    },
  });
  expect(memory.lastRuns(1).plan).not.toBeNull();
  expect(memory.lastRuns(2).plan).toBeNull();
  const buys = createBuyMemory();
  buys.bought(1, { square: 48, level: 1 }, 1000);
  expect(buys.withBought(1, ACCOUNT, 500).squares[48]!.level).toBe(1);
  expect(buys.withBought(2, ACCOUNT, 500).squares[48]!.level).toBe(0);
  // A Save from after it knows better.
  expect(buys.withBought(1, ACCOUNT, 1_000_000)).toBe(ACCOUNT);
  const trips = createTripMemory();
  trips.belongsTo(1);
  trips.foundOne(26, 0);
  trips.belongsTo(2);
  expect(trips.trip(0).found).toEqual([]);
});

describe("how its work ended", () => {
  const TRIP_ONLY = { buy: false, lenses: false, shapes: false };
  const NONE_DUE = {
    map: 305,
    missing: [MEDIUM.missing],
    rolls: 0,
    switches: TRIP_ONLY,
  };

  test("done, and then nothing due, with the reason of each job", async () => {
    const run = sim({ points: 2 });
    expect(await workOf(run)).toEqual({ kind: "done" });
    expect(await workOf(run)).toEqual({
      kind: "nothingDue",
      why: expect.stringMatching(/^Observation trip: .*; Grid shapes: /),
    });
  });

  test("without a Save that tells what is due it is failed", async () => {
    const none = sim();
    none.deps.save.latest = () => null;
    expect(await workOf(none)).toEqual(failed("Save"));
    expect(none.input()).toEqual([]);

    for (const options of [{ points: 2 }, NONE_DUE]) {
      const cached = sim(options);
      const latest = cached.deps.save.latest()!;
      cached.deps.save.latest = () => ({ ...latest, fromCache: true });
      expect(await workOf(cached)).toEqual(failed("before the app started"));
    }
  });

  test("a Save of a day that is over does not say that no roll is left", async () => {
    const run = sim(NONE_DUE);
    const latest = run.deps.save.latest()!;
    run.deps.save.latest = () => latest;
    expect(await workOf(run)).toMatchObject({ kind: "nothingDue" });
    await run.deps.wait(24 * HOUR);
    expect(await workOf(run)).toEqual(failed("the daily reset has passed"));
  });

  test("a plan that is not made is a failure, also when the trip was made", async () => {
    const early = sim({ switches: { buy: false } });
    early.deps.plan = () => Promise.reject(new Error("no worker"));
    expect(await workOf(early)).toEqual(failed("nothing could be planned"));
    expect(early.input()).toEqual([]);

    const later = sim({
      map: 305,
      missing: [MEDIUM.missing],
      rolls: 3,
      outcomes: ["find"],
    });
    later.deps.plan = () => Promise.reject(new Error("no worker"));
    expect(await workOf(later)).toEqual(failed("nothing could be planned"));
    expect(later.character.found).toEqual([MEDIUM.missing]);
  });

  test("a job that failed, a character that stays and Frozen Frames", async () => {
    const lost = sim({
      map: 305,
      missing: [MEDIUM.missing],
      rolls: 3,
      outcomes: Array<"lost">(9).fill("lost"),
      switches: TRIP_ONLY,
    });
    expect(await workOf(lost)).toEqual(failed("Observation trip: "));

    const gone = sim();
    gone.state.deskIsGone = true;
    expect(await workOf(gone)).toEqual(
      failed("the Research screen did not open")
    );

    const frozen = sim({ points: 0 });
    frozen.deps.game.drag = async () => {
      throw new FrozenFrames("nothing changes");
    };
    expect(await workOf(frozen)).toEqual(failed("nothing changes"));
  });

  test("a newer Save that leaves nothing to do, and one that does not come", async () => {
    for (const [saveComes, work] of [
      [true, { kind: "nothingDue", why: expect.stringContaining("trip: ") }],
      [false, failed("no Save says yet what became of the last roll")],
    ] as const) {
      const run = sim({
        map: 305,
        missing: [MEDIUM.missing],
        rolls: 1,
        switches: TRIP_ONLY,
      });
      run.deps.memories.trips.rollSent({
        observation: MEDIUM.missing,
        before: 1,
        sentAt: run.deps.now(),
      });
      // The game took it.
      run.character.rolls = 0;
      if (!saveComes) {
        run.saves.length = 0;
      }
      expect(await workOf(run)).toEqual(work);
      expect(run.input()).toEqual([]);
      expect(run.summaries).toEqual([]);
    }
  });

  test("a job that the screen contradicted stays a failure while its new try waits", async () => {
    const run = sim({ points: 2 });
    run.state.upgradeSticks = true;
    for (let i = 0; i < 2; i++) {
      expect((await workOf(run)).kind).toBe("failed");
      await run.deps.wait(MINUTE);
    }
  });

  test("a rate off the formula is not to be tried again", async () => {
    const run = sim({ points: 0 });
    run.state.offOnceMoved = 1.05;
    for (let i = 0; i < 2; i++) {
      expect(await workOf(run)).toEqual(
        failed("until Research Auto is started again", false)
      );
    }
  });
});
