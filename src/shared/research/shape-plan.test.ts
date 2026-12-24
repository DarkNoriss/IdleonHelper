import { describe, expect, it } from "bun:test";
import type { GridShape } from "@/types/research";
import { LEAST_GAIN, planLenses } from "./lens-plan";
import { expPerHour, type ResearchAccount } from "./rules";
import { plannedOwners } from "./shape-moves";
import { touchSets } from "./shape-places";
import { planLayout, planShapes, type ShapePlanInput } from "./shape-plan";
import { playSteps, SHAPE_LIMITS, touchedSquares } from "./shapes";
import { EXP_SQUARES, SHAPES } from "./tables";
import {
  KNOWN,
  MULTIPLIER,
  rate,
  RESEARCH,
  SCREEN_RATE,
  withOwners,
  withSquares,
} from "./testing/known-account";

const CIRCLE = 1;
const MICROSQUARE = 2;
const FROM = RESEARCH.shapes.slice(0, 4);
const input: ShapePlanInput = {
  account: KNOWN,
  multiplier: MULTIPLIER,
  shapes: FROM,
};

/** Numbers from 0 to 1, the same on every run. */
const numbers = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
  return seed / 2 ** 31;
};

describe("The Grid shape plan on the known Save", () => {
  const { lenses, shapes: plan } = planLayout(input);

  it("is the joint search's: the blue circle on square 125, +0.46%", () => {
    expect(plan.moves).toHaveLength(1);
    expect(plan.moves[0]).toMatchObject({ shape: CIRCLE, kind: "place" });
    expect(plan.squares[125]!.shape).toBe(CIRCLE);
    expect(plan.atOnce).toBeCloseTo(0.0046, 4);
    expect(plan).toMatchObject({
      asPlanned: true,
      proven: true,
      shortest: true,
      missing: [],
    });
    for (const i of EXP_SQUARES.filter((square) => square !== 125)) {
      if (![50, 68].includes(i)) {
        expect(plan.squares[i]!.shape).toBe(KNOWN.squares[i]!.shape);
      }
    }
  });

  it("is the same with today's Lenses, for today and for 30 days", () => {
    for (const goal of ["today", "30 days"] as const) {
      const { squares, atOnce } = planShapes(input, goal);
      expect(squares).toEqual(plan.squares);
      expect(rate({ ...KNOWN, squares }) / SCREEN_RATE - 1).toBeCloseTo(
        atOnce!,
        6
      );
    }
  });

  it("earns more in 30 days too, and leaves the Lens plan alone", () => {
    expect(plan.in30Days).toBeGreaterThan(LEAST_GAIN);
    const alone = planLenses(input).invest;
    expect(lenses.invest.lenses).toEqual(alone.lenses);
    expect(lenses.invest.atOnce).toBeCloseTo(alone.atOnce!, 9);
  });

  it("is a layout the game would give, played move by move", () => {
    const { squares } = playSteps(
      { squares: KNOWN.squares, shapes: FROM },
      plan.moves.flatMap(({ shape, to }) => [
        { shape, to, passes: 1 },
        { shape, passes: 3 },
      ])
    );
    expect(squares).toEqual(plan.squares);
  });

  it("finds nothing more to move once it is played", () => {
    const after = planLayout({
      ...input,
      account: { ...KNOWN, squares: plan.squares },
      shapes: plan.shapes,
    }).shapes;
    expect(after.moves).toEqual([]);
    expect(after.atOnce).toBe(0);
  });
});

/** The known grid with only some squares bought, and each square owned by the
 *  strongest of the shapes on it. */
const smallInput = (seed: number): ShapePlanInput => {
  const next = numbers(seed);
  const keep = [51, 72, 90, 93, 110, 125, 89, 109, 126, 88].filter(
    () => next() < 0.75
  );
  const shapes = [0, 1, 2].map((shape): GridShape => {
    const angle = [0, 0, 35][Math.floor(next() * 3)]!;
    const sets = touchSets(shape, angle);
    const { places } = sets[Math.floor(next() * sets.length)]!;
    return { ...places[Math.floor(next() * places.length)]!, angle };
  });
  const account = withSquares(
    KNOWN,
    Object.fromEntries(
      KNOWN.squares.map((_, i) => [
        i,
        keep.includes(i)
          ? { level: Math.max(1, KNOWN.squares[i]!.level) }
          : { level: 0 },
      ])
    )
  );
  const bare = account.squares.map((square) => ({ ...square, shape: null }));
  const owners = plannedOwners(bare, shapes);
  return {
    multiplier: MULTIPLIER,
    shapes,
    account: {
      ...account,
      squares: bare.map((square, i) => ({
        ...square,
        shape: owners.get(i)?.[0] ?? null,
      })),
    },
  };
};

describe("The Grid shape plan of a small account", () => {
  const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);

  /** Every layout there is, by the bought squares each shape touches. */
  const everyLayout = function* ({ account, shapes }: ShapePlanInput) {
    const bought = (on: readonly number[]) =>
      on.filter((i) => account.squares[i]!.level > 0);
    const [first, second, third] = shapes.map((place, shape) => {
      const present = bought(touchedSquares(shape, place));
      const all = new Map(
        touchSets(shape, place.angle).map(({ squares }) => {
          const on = bought(squares);
          return [on.join(), { on, moved: 1 }];
        })
      );
      return [...all.set(present.join(), { on: present, moved: 0 }).values()];
    });
    for (const a of first!) {
      for (const b of second!) {
        for (const c of third!) {
          // The microsquare gives 50%, the diamond 25%, the circle 15%.
          const owners = new Map([
            ...b.on.map((i) => [i, 1] as const),
            ...a.on.map((i) => [i, 0] as const),
            ...c.on.map((i) => [i, 2] as const),
          ]);
          yield { owners, moved: a.moved + b.moved + c.moved };
        }
      }
    }
  };

  it("is the best of every layout there is, then keeps boosts, then moves least", () => {
    let moved = 0;
    for (const seed of SEEDS) {
      const task = smallInput(seed);
      const { account, shapes } = task;
      const plan = planShapes(task, "today");
      const now = rate(account);
      const boosted = account.squares.flatMap(({ shape }, i) =>
        shape !== null && !EXP_SQUARES.includes(i) ? [i] : []
      );
      const known = new Map<string, number>();
      const best = [0, 0, 0];
      for (const { owners, moved: moves } of everyLayout(task)) {
        const name = EXP_SQUARES.map((i) => owners.get(i)).join();
        const value =
          known.get(name) ??
          rate({
            ...account,
            squares: account.squares.map(({ level }, i) => ({
              level,
              shape: owners.get(i) ?? null,
            })),
          });
        known.set(name, value);
        const rank = [
          value,
          boosted.filter((i) => owners.has(i)).length,
          -moves,
        ];
        const more =
          value > best[0]! * (1 + 1e-9) ||
          (value >= best[0]! * (1 - 1e-9) &&
            (rank[1]! > best[1]! ||
              (rank[1] === best[1] && rank[2]! > best[2]!)));
        if (more) {
          best.splice(0, 3, ...rank);
        }
      }
      if (best[0]! < now * (1 + LEAST_GAIN)) {
        expect(plan.moves).toEqual([]);
        continue;
      }
      moved++;
      expect(plan).toMatchObject({ asPlanned: true, proven: true });
      expect(
        rate({ ...account, squares: plan.squares }) / best[0]!
      ).toBeCloseTo(1, 9);
      expect(
        boosted.filter((i) => plan.squares[i]!.shape !== null)
      ).toHaveLength(best[1]!);
      expect(
        plan.shapes.filter(
          ({ x, y }, i) => x !== shapes[i]!.x || y !== shapes[i]!.y
        )
      ).toHaveLength(-best[2]!);
    }
    expect(moved).toBeGreaterThan(5);
  });

  it("takes the place that needs fewer steps when the EXP and the boosts are equal", () => {
    const shapes: GridShape[] = [
      { x: 314, y: 296, angle: 0 },
      { x: 232, y: 168, angle: 35 },
      { x: 354, y: 162, angle: 0 },
      { x: 320, y: 140, angle: 0 },
    ];
    const bare = KNOWN.squares.map((square) => ({ ...square, shape: null }));
    const owners = plannedOwners(bare, shapes);
    const squares = bare.map((square, i) => ({
      ...square,
      shape: owners.get(i)?.[0] ?? null,
    }));
    const task = { ...input, account: { ...KNOWN, squares }, shapes };
    expect(planShapes(task, "today").moves).toHaveLength(4);
  });

  it("looks at places 2 px apart on the Research grid and never turns a shape", () => {
    for (const seed of SEEDS) {
      const task = smallInput(seed);
      const plan = planShapes(task, "today");
      expect(plan.shapes.map(({ angle }) => angle)).toEqual(
        task.shapes.map(({ angle }) => angle)
      );
      for (const { shape, to } of plan.moves) {
        const { width, height } = SHAPES[shape]!;
        expect([to.x % 2, to.y % 2]).toEqual([0, 0]);
        expect(to.x).toBeGreaterThanOrEqual(SHAPE_LIMITS.left);
        expect(to.y).toBeGreaterThanOrEqual(SHAPE_LIMITS.top);
        expect(to.x + width).toBeLessThanOrEqual(SHAPE_LIMITS.right);
        expect(to.y + height).toBeLessThanOrEqual(SHAPE_LIMITS.bottom);
      }
    }
  });
});

describe("What is worth a move", () => {
  /** The known account with the bonus that square 125 raises at `percent`. */
  const withButton = (percent: number): ShapePlanInput => ({
    ...input,
    account: {
      ...KNOWN,
      bonuses: { ...KNOWN.bonuses, button0: percent },
    },
  });

  it("is 0.1% more, and nothing less", () => {
    // The circle gains on square 125 and loses on squares 50 and 68.
    const plan = planShapes(withButton(16), "today");
    expect(plan.moves).toHaveLength(1);
    expect(plan.atOnce).toBeGreaterThan(LEAST_GAIN);
    const less = planShapes(withButton(14), "today");
    expect(less).toMatchObject({ moves: [], atOnce: 0 });
    expect(less.shapes).toEqual([...FROM]);
  });

  it("is never worse than now when the search stops at its limit", () => {
    const { proven, atOnce } = planShapes(input, "today", { layouts: 1 });
    expect(proven).toBe(false);
    expect(atOnce).toBeGreaterThanOrEqual(0);
  });

  it("names a bonus it had to count as 0", () => {
    const plan = planLayout({
      ...input,
      account: { ...KNOWN, bonuses: { ...KNOWN.bonuses, button0: null } },
    }).shapes;
    expect(plan.moves).toEqual([]);
    expect(plan.missing).toEqual(["button0"]);
  });

  it("is nothing without a Lens or without a shape", () => {
    const none = planLayout({ ...input, account: { ...KNOWN, lenses: [] } });
    expect(none.shapes).toMatchObject({ moves: [], atOnce: null });
    expect(planLayout({ ...input, shapes: [] }).shapes.moves).toEqual([]);
  });
});

describe("Lenses and shapes in turn", () => {
  it("plan the Lenses again for the shapes that squares 52, 72 and 93 get", () => {
    // One Glass and two Observations: the later one counts more alone, the
    // earlier one with its Insight once the microsquare, which lies beside
    // its squares here, raises square 93.
    const [earlier, later] = [20, 25];
    const account: ResearchAccount = {
      ...withOwners(KNOWN, { 93: null, 94: null }),
      lenses: [{ kind: "magnifyingGlass", observation: later }],
      observations: KNOWN.observations.map((_, o) => ({
        found: [0, earlier, later].includes(o),
        insightLevel: o === earlier ? 11 : o === later ? 2 : 0,
        insightExp: 0,
      })),
    };
    const shapes = FROM.with(MICROSQUARE, { x: 20, y: 40, angle: 0 });
    expect(
      planLenses({ account, multiplier: MULTIPLIER }).invest.lenses
    ).toEqual([...account.lenses]);
    const plan = planLayout({ ...input, account, shapes });
    expect(plan.shapes.squares[93]!.shape).toBe(MICROSQUARE);
    const planned = { ...account, squares: plan.shapes.squares };
    const again = planLenses({ account: planned, multiplier: MULTIPLIER });
    expect(again.invest.lenses).toEqual([
      { kind: "magnifyingGlass", observation: earlier },
    ]);
    expect(plan.lenses.invest.lenses).toEqual(again.invest.lenses);
    // Its gain is on the shapes as they lie: the Lenses move first.
    const of = (lenses: ResearchAccount["lenses"]) =>
      expPerHour({ ...account, lenses }, MULTIPLIER).value;
    expect(plan.lenses.invest.atOnce).toBeCloseTo(
      of(plan.lenses.invest.lenses) / of(account.lenses) - 1,
      9
    );
  });
});

describe("with one of the two left to the player", () => {
  it("plans the Grid shapes for the Lenses as they lie", () => {
    const { shapes } = planLayout(input, { lenses: true, shapes: false });
    // Today's EXP counts, since nobody trades it for Insight.
    const now = expPerHour(KNOWN, MULTIPLIER).value;
    const then = expPerHour(
      { ...KNOWN, squares: shapes.squares },
      MULTIPLIER
    ).value;
    expect(then).toBeGreaterThanOrEqual(now);
  });

  it("plans the Lenses as without Grid shapes to move", () => {
    const { lenses } = planLayout(input, { lenses: false, shapes: true });
    expect(lenses).toEqual(planLenses(input));
  });
});
