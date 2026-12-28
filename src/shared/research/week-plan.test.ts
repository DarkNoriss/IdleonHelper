import { describe, expect, it } from "bun:test";
import { LEAST_GAIN, lensMoves, PLAN_MULTIPLIER } from "./lens-plan";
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
  ofFewLenses,
  RESEARCH,
  withFewFound,
} from "./testing/known-account";
import {
  type LayoutPart,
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
  expect(plan.whole).toMatchObject({ order: [], in7Days: 0, atOnce: 0 });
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

  // Lenses thrown on the found Observations, the same on every run.
  it.each([7, 8, 9])(
    "earns no less than the present layout, whatever lies where (seed %d)",
    (thrownBy) => {
      let seed = thrownBy;
      const next = (below: number) => {
        seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
        return Math.floor((seed / 2 ** 31) * below);
      };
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
  );
});

describe("the parts it moves", () => {
  const all = planWeek(inputOf(FEW));

  it("are both when both are needed, in the order they are played", () => {
    expect(all.whole.order).toEqual(["lenses", "shapes"]);
  });

  it("are the Lenses alone when the Grid shapes lie well, or there are none", () => {
    const { shapes, squares } = all.whole;
    const shaped = inputOf({ ...FEW, squares }, { shapes });
    expect(planWeek(shaped).whole.order).toEqual(["lenses"]);
    const none = FEW.squares.map((square) => ({ ...square, shape: null }));
    const bare = planWeek(inputOf({ ...FEW, squares: none }, { shapes: [] }));
    expect(bare.whole.order).toEqual(["lenses"]);
    expect(bare.shapes.moves).toEqual([]);
  });

  it("are the Grid shapes alone when the Lenses lie well", () => {
    const { lenses } = all.lenses;
    const plan = planWeek(inputOf({ ...FEW, lenses }));
    expect(plan.whole.order).toEqual(["shapes"]);
    expect(plan.whole.in7Days).toBeGreaterThanOrEqual(LEAST_GAIN);
  });
});

describe("the Runs it names, played once in their order", () => {
  /** What the jobs do, each for the layout the one before left. */
  const play = (input: ShapePlanInput, order: readonly LayoutPart[]) =>
    order.reduce((at, part) => {
      if (part === "lenses") {
        const { lenses, moves } = planWeekLenses(at);
        expect(moves).toBeGreaterThan(0);
        return { ...at, account: { ...at.account, lenses } };
      }
      const { shapes, squares, moves } = planWeekShapes(at);
      expect(moves.length).toBeGreaterThan(0);
      return { ...at, shapes, account: { ...at.account, squares } };
    }, input);

  // One pass of Lenses, then Grid shapes left up to 17 points of these gains.
  it.each([9, 13])(
    "place the whole layout, also where one pass is not enough (seed %d)",
    (seed) => {
      const input = {
        ...inputOf(ofFewLenses(seed)),
        multiplier: PLAN_MULTIPLIER,
      };
      const { whole } = planWeek(input);
      // Lenses, then Grid shapes, once each, is not enough here.
      expect(whole.order).not.toEqual(["lenses", "shapes"]);
      const after = play(input, whole.order);
      expect(lensMoves(after.account.lenses, whole.lenses)).toBe(0);
      expect(after.shapes).toEqual(whole.shapes);
      expect(after.account.squares).toEqual(whole.squares);
      expect(earnedIn7Days(after) / earnedIn7Days(input) - 1).toBeCloseTo(
        whole.in7Days!,
        9
      );
      // One pass of the old order is not better.
      const once = play(input, ["lenses", "shapes"]);
      expect(earnedIn7Days(after)).toBeGreaterThanOrEqual(
        earnedIn7Days(once) * (1 - LEAST_GAIN)
      );
    }
  );
});

it("can name three Runs, and never more than four", () => {
  // Some Grid squares thrown back to level 0, and the shapes on the others.
  let state = 3 * 104_729 + 7;
  const next = (below: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return Math.floor((state / 2 ** 31) * below);
  };
  const few = ofFewLenses(3);
  const squares = KNOWN.squares.map((square) =>
    next(3) === 0 || square.level < 1
      ? { ...square, level: 0, shape: null }
      : square
  );
  const observations = few.observations.map((one) => ({
    ...one,
    insightLevel: next(25),
  }));
  const input = inputOf(
    { ...few, squares, observations },
    { multiplier: PLAN_MULTIPLIER }
  );
  const three = planWeek(input);
  expect(three.whole.order).toEqual(["shapes", "lenses", "shapes"]);
  const two = planWeek(input, 2);
  expect(two.whole.order.length).toBeLessThanOrEqual(2);
  expect(two.whole.in7Days!).toBeLessThan(three.whole.in7Days!);
  // No account tried needs a fourth.
  expect(planWeek(input, 9).whole).toEqual(three.whole);
});

describe("a Lens outside the Lens panel", () => {
  const glass = FEW.lenses.findIndex(({ kind }) => kind === "magnifyingGlass");
  const lyingAt = (x: number) =>
    FEW.lenses.map((lens, slot) =>
      slot === glass ? { ...lens, x, y: 200, observation: null } : lens
    );

  it("is on no Observation of the plan, and gives it no gain", () => {
    const outside = inputOf({ ...FEW, lenses: lyingAt(300) });
    const { whole, lenses } = planWeek(outside);
    for (const plan of [whole, lenses]) {
      expect(plan.lenses).toHaveLength(FEW.lenses.length);
      expect(
        plan.lenses.filter(({ observation }) => observation === null)
      ).toEqual([{ kind: "magnifyingGlass", observation: null }]);
    }
    // Once it is there, only the player can earn more.
    const after = placed(outside, { whole } as WeekPlan);
    const lying = after.account.lenses.map((lens) =>
      lens.observation === null ? { ...lens, x: 300, y: 200 } : lens
    );
    expectNoMove(
      planWeek({ ...after, account: { ...after.account, lenses: lying } })
    );
    const without = inputOf({
      ...FEW,
      lenses: FEW.lenses.filter((_, slot) => slot !== glass),
    });
    expect(whole.in7Days).toBeCloseTo(planWeek(without).whole.in7Days!, 9);
  });

  it("is placed when it lies on the panel", () => {
    const { lenses } = planWeekLenses(
      inputOf({ ...FEW, lenses: lyingAt(800) })
    );
    expect(lenses.every(({ observation }) => observation !== null)).toBe(true);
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
  it("has the same best layout by the numbers every job plans with as by the measured ones", () => {
    const measured = planWeek(inputOf(FEW));
    const assumed = planWeek(inputOf(FEW, { multiplier: PLAN_MULTIPLIER }));
    expect(assumed.whole.order).toEqual(measured.whole.order);
    expect(
      lensMoves(measured.whole.lenses, assumed.whole.lenses)
    ).toBeLessThanOrEqual(2);
  });

  it("gives no gain where nothing can be earned, and moves nothing", () => {
    const plan = planWeek(inputOf({ ...FEW, level: 0 }));
    expect(plan.whole).toMatchObject({ order: [], in7Days: null });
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
