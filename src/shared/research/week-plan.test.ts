import { describe, expect, it } from "bun:test";
import { assumedMultiplier, LEAST_GAIN, lensMoves } from "./lens-plan";
import {
  lensesPerObservation,
  type PlacedLens,
  playForward,
  type ResearchAccount,
} from "./rules";
import type { ShapePlanInput } from "./shape-plan";
import {
  KNOWN,
  MULTIPLIER,
  RESEARCH,
  withFewFound,
} from "./testing/known-account";
import {
  planWeek,
  planWeekLenses,
  planWeekShapes,
  type WeekPlan,
} from "./week-plan";

const SHAPES = RESEARCH.shapes.slice(0, 4);
/** 11 Observations found: a plan in a fraction of the time. */
const FEW = withFewFound(KNOWN);
const inputOf = (
  account: ResearchAccount,
  change: Partial<ShapePlanInput> = {}
): ShapePlanInput => ({
  account,
  multiplier: MULTIPLIER,
  shapes: SHAPES,
  ...change,
});

const earnedIn7Days = ({ account, multiplier }: ShapePlanInput): number =>
  playForward(account, multiplier, 7 * 24).value.earned;

/** The input after a whole plan was placed. */
const placed = (
  input: ShapePlanInput,
  { whole }: WeekPlan
): ShapePlanInput => ({
  ...input,
  account: { ...input.account, lenses: whole.lenses, squares: whole.squares },
  shapes: whole.shapes,
});

const expectNoMove = (plan: WeekPlan): void => {
  expect(plan.lenses.moves).toBe(0);
  expect(plan.shapes.moves).toEqual([]);
  expect(plan.whole).toMatchObject({ parts: [], in7Days: 0, atOnce: 0 });
};

describe("the best layout over 7 days", () => {
  const input = inputOf(FEW);
  const plan = planWeek(input);

  it("gains what playing 7 days forward with it earns more", () => {
    const now = earnedIn7Days(input);
    expect(plan.whole.in7Days).toBeGreaterThan(0.3);
    expect(plan.whole.in7Days).toBeCloseTo(
      earnedIn7Days(placed(input, plan)) / now - 1,
      9
    );
    // The Insight that grows on the way counts: it is more than at once.
    expect(plan.lenses.in7Days!).toBeGreaterThan(plan.lenses.atOnce!);
  });

  it("moves nothing when it is planned again from its own result", () => {
    expectNoMove(planWeek(placed(input, plan)));
  });

  it("is what the two Scripts place, one after the other", () => {
    const lenses = planWeekLenses(input);
    expect(lenses).toEqual(plan.lenses);
    const after = inputOf({ ...FEW, lenses: lenses.lenses });
    const shapes = planWeekShapes(after);
    expect(shapes.moves).toHaveLength(1);
    const { lenses: _, shapes: places, ...rest } = plan.whole;
    expect(rest.squares).toEqual(shapes.squares);
    expect(places).toEqual(shapes.shapes);
    expect(planWeekShapes(input)).toEqual(plan.shapes);
  });

  it("is the same for the same input, however the Lenses are listed", () => {
    expect(planWeek(input)).toEqual(plan);
    const turned = planWeek(
      inputOf({ ...FEW, lenses: [...FEW.lenses].reverse() })
    );
    expect(lensMoves(plan.whole.lenses, turned.whole.lenses)).toBe(0);
  });

  it("earns no less than the present layout, whatever lies where", () => {
    // Lenses thrown on the found Observations, the same on every run.
    let seed = 7;
    const next = (below: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return Math.floor((seed / 2 ** 31) * below);
    };
    for (let tries = 0; tries < 4; tries++) {
      const left = Array(11).fill(lensesPerObservation(FEW.level)) as number[];
      const lenses = FEW.lenses.map(({ kind }): PlacedLens => {
        let o = next(11);
        while (left[o] === 0) {
          o = (o + 1) % 11;
        }
        left[o]!--;
        return { kind, observation: o };
      });
      const thrown = inputOf({ ...FEW, lenses });
      const of = planWeek(thrown);
      const after = placed(thrown, of);
      expect(earnedIn7Days(after)).toBeGreaterThanOrEqual(
        earnedIn7Days(thrown)
      );
      expectNoMove(planWeek(after));
    }
  }, 60_000);
});

describe("the parts it names", () => {
  const all = planWeek(inputOf(FEW));

  it("are both when both are needed, in the order they are played", () => {
    expect(all.whole.parts).toEqual(["lenses", "shapes"]);
  });

  it("are the Lenses alone when the Grid shapes lie well, or there are none", () => {
    const { shapes, squares } = all.whole;
    const shaped = inputOf({ ...FEW, squares }, { shapes });
    expect(planWeek(shaped).whole.parts).toEqual(["lenses"]);
    const none = FEW.squares.map((square) => ({ ...square, shape: null }));
    const bare = planWeek(inputOf({ ...FEW, squares: none }, { shapes: [] }));
    expect(bare.whole.parts).toEqual(["lenses"]);
    expect(bare.shapes.moves).toEqual([]);
  });

  it("are the Grid shapes alone when the Lenses lie well", () => {
    const { lenses } = all.lenses;
    const plan = planWeek(inputOf({ ...FEW, lenses }));
    expect(plan.whole.parts).toEqual(["shapes"]);
    expect(plan.whole.in7Days).toBeGreaterThanOrEqual(LEAST_GAIN);
  });
});

describe("a Loose Lens", () => {
  it("is placed however little it earns, and none is left over", () => {
    const { whole } = planWeek(inputOf(FEW));
    // A Monocle that has nothing to do for 7 days: its Insight comes too late.
    const lenses = whole.lenses.map((lens) => ({ ...lens }));
    const slot = lenses.findIndex(({ kind }) => kind === "opticalMonocle");
    lenses[slot]!.observation = null;
    const loose = inputOf(
      { ...FEW, lenses, squares: whole.squares },
      { shapes: whole.shapes }
    );
    const plan = planWeekLenses(loose);
    expect(plan.moves).toBeGreaterThan(0);
    expect(plan.lenses.every(({ observation }) => observation !== null)).toBe(
      true
    );
  });

  it("stays where no Observation has room", () => {
    const observations = FEW.observations.map((one, o) => ({
      ...one,
      found: o < 1,
    }));
    const room = lensesPerObservation(FEW.level);
    const lenses = Array.from({ length: room + 1 }, (_, i) => ({
      kind: "magnifyingGlass" as const,
      observation: i < room ? 0 : null,
    }));
    const plan = planWeekLenses(inputOf({ ...FEW, observations, lenses }));
    expect(plan.moves).toBe(0);
  });
});

describe("an account with something missing", () => {
  it("is planned with the assumed Additive part when none is measured", () => {
    const measured = planWeek(inputOf(FEW));
    const assumed = planWeek(
      inputOf(FEW, { multiplier: assumedMultiplier(FEW, 779.67) })
    );
    expect(assumed.whole.parts).toEqual(measured.whole.parts);
    expect(
      lensMoves(measured.whole.lenses, assumed.whole.lenses)
    ).toBeLessThanOrEqual(2);
  });

  it("gives no gain where nothing can be earned, and moves nothing", () => {
    const plan = planWeek(inputOf({ ...FEW, level: 0 }));
    expect(plan.whole).toMatchObject({ parts: [], in7Days: null });
  });

  it("names the bonuses it counted as 0", () => {
    const bonuses = { ...FEW.bonuses, jelly7: null };
    expect(planWeek(inputOf({ ...FEW, bonuses })).missing).toEqual(["jelly7"]);
  });

  it("goes by the totals that the open Research screen counts anew", () => {
    const counted = { insightLevels: 0, finds: 0 };
    expect(planWeekLenses(inputOf({ ...FEW, counted }))).toEqual(
      planWeekLenses(inputOf(FEW))
    );
  });
});
