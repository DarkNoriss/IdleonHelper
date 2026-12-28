/**
 * The best layout (#781, ADR 0113): the Lenses and the Grid shapes that earn
 * the most Research EXP in the 7 days from a Save, placed once and left alone,
 * with the Insight that grows on the way. The alert, the page and both Scripts
 * take it from here. One search takes a second or more, so it belongs in a
 * worker (ADR 0014).
 */
import type { GridShape, GridSquare } from "@/types/research";
import { isOutOfReach } from "./lens-moves";
import {
  LEAST_GAIN,
  lensMoves,
  type LensPlanInput,
  planLenses,
  withLoosePlaced,
} from "./lens-plan";
import {
  expPerHour,
  lensesPerObservation,
  openObservations,
  type PlacedLens,
  playForward,
  type ResearchAccount,
  type ResearchBonus,
} from "./rules";
import {
  planShapes,
  type ShapeGoal,
  type ShapePlan,
  type ShapePlanInput,
} from "./shape-plan";
import { OBSERVATIONS } from "./tables";

/** How far ahead the best layout looks. */
export const WEEK_DAYS = 7;
const WEEK_HOURS = WEEK_DAYS * 24;
/** The least gain that a step of the search goes on for. A smaller one would
 *  cost a drag for nothing. */
const LEAST_STEP = 1e-4;
/** How often a Lens plan is tried again from its own result. Two did on every
 *  account tried. */
const ROUNDS = 5;
/** The most Runs one layout may take. */
const MOST_RUNS = 4;

type Gains = {
  /** The change of Research EXP per hour at once, as a share; null when
   *  nothing is earned now. */
  atOnce: number | null;
  /** The change of the Research EXP earned in the 7 days, as a share; null when
   *  nothing is earned without it. */
  in7Days: number | null;
};

export type WeekLenses = Gains & {
  /** Every Lens where it should lie. */
  lenses: PlacedLens[];
  /** Lenses that change their place; 0 when nothing is worth a move. */
  moves: number;
};

export type WeekShapes = Gains &
  ShapePlan & {
    /** What its moves were scored by. */
    goal: ShapeGoal;
  };

/** The parts of a layout, one for each job that places it. */
export const LAYOUT_PARTS = ["lenses", "shapes"] as const;
export type LayoutPart = (typeof LAYOUT_PARTS)[number];

export type WeekLayout = Gains & {
  lenses: PlacedLens[];
  shapes: GridShape[];
  squares: GridSquare[];
  /** The jobs that place it, each played once and in this order. One can come
   *  twice: another place of the Grid shapes can want other Lenses. */
  order: LayoutPart[];
};

export type WeekPlan = {
  /** The `lenses` mode's: for the Grid shapes as they lie. */
  lenses: WeekLenses;
  /** The `shapes` mode's: for the Lenses as they lie. */
  shapes: WeekShapes;
  /** Both together. */
  whole: WeekLayout;
  /** Bonuses counted as 0 on the way. */
  missing: ResearchBonus[];
};

type Layout = {
  lenses: readonly PlacedLens[];
  shapes: readonly GridShape[];
  squares: readonly GridSquare[];
};

const gain = (after: number, before: number): number | null =>
  before > 0 ? after / before - 1 : null;

const nameOf = (lenses: readonly PlacedLens[]): string =>
  lenses
    .map(({ kind, observation }) => `${kind}${observation}`)
    .sort()
    .join();

/** Whether `after` is worth a move from `before`; from nothing, anything is. */
const isWorth = (after: number, before: number): boolean =>
  before > 0 ? after >= before * (1 + LEAST_GAIN) : after > 0;

/** Asks once for each layout, whoever asks. */
const once = <T>(work: (from: Layout) => T): ((from: Layout) => T) => {
  const known = new Map<Layout, T>();
  return (from) => {
    if (!known.has(from)) {
      known.set(from, work(from));
    }
    return known.get(from) as T;
  };
};

const plannerFor = ({ account: given, multiplier, shapes }: ShapePlanInput) => {
  // The Research screen is open while anything moves: its totals are new.
  const { counted: _, ...rest } = given;
  // A Lens no Script can move is no part of the search, and in every plan.
  const outside = rest.lenses.filter(isOutOfReach);
  const account: ResearchAccount = {
    ...rest,
    lenses: rest.lenses.filter((lens) => !isOutOfReach(lens)),
  };
  const present: Layout = {
    lenses: account.lenses.map(({ kind, observation }) => ({
      kind,
      observation,
    })),
    shapes,
    squares: account.squares,
  };
  const room = lensesPerObservation(account.level);
  const usable = new Set(
    OBSERVATIONS.slice(0, openObservations(account)).flatMap(({ level }, o) =>
      account.observations[o]?.found && account.level >= level ? [o] : []
    )
  );
  const withLayout = ({ lenses, squares }: Layout): ResearchAccount => ({
    ...account,
    lenses,
    squares,
  });

  /** By the owners of the Grid squares, then by the Lenses. */
  const played = new Map<string, Map<string, number>>();
  const earned = (of: Layout): number => {
    const owners = of.squares.map(({ shape }) => shape ?? "").join();
    const known = played.get(owners) ?? new Map<string, number>();
    played.set(owners, known);
    const name = nameOf(of.lenses);
    const found =
      known.get(name) ??
      playForward(withLayout(of), multiplier, WEEK_HOURS).value.earned;
    known.set(name, found);
    return found;
  };

  /** Every layout with one Lens moved, or two swapped. */
  const around = (lenses: readonly PlacedLens[]): PlacedLens[][] => {
    const on = (o: number | null): number =>
      lenses.filter(({ observation }) => observation === o).length;
    const free = [...usable].filter((o) => on(o) < room);
    const canMove = ({ kind, observation }: PlacedLens): boolean =>
      kind !== null && observation !== null && usable.has(observation);
    return lenses.flatMap((lens, i) => {
      if (!canMove(lens)) {
        return [];
      }
      const put = (changes: Record<number, number | null>) =>
        lenses.map((one, k) =>
          k in changes ? { ...one, observation: changes[k]! } : one
        );
      return [
        ...free
          .filter((o) => o !== lens.observation)
          .map((o) => put({ [i]: o })),
        ...lenses.flatMap((other, j) =>
          j > i &&
          canMove(other) &&
          other.kind !== lens.kind &&
          other.observation !== lens.observation
            ? [put({ [i]: other.observation, [j]: lens.observation })]
            : []
        ),
      ];
    });
  };

  /** Moves one Lens or swaps two for as long as the 7 days earn more. */
  const climb = (start: Layout): Layout => {
    let at = start;
    for (;;) {
      let best: Layout | null = null;
      let most = earned(at) * (1 + LEAST_STEP);
      const seen = new Set<string>();
      for (const lenses of around(at.lenses)) {
        const name = nameOf(lenses);
        if (!seen.has(name)) {
          seen.add(name);
          const next = { ...at, lenses };
          if (earned(next) > most) {
            most = earned(next);
            best = next;
          }
        }
      }
      if (best === null) {
        return at;
      }
      at = best;
    }
  };

  /** The Lenses planned for the Grid shapes as they lie; a Loose Lens is
   *  placed whatever it earns. */
  const moveLenses = once((from): Layout => {
    let at: Layout = {
      ...from,
      lenses: withLoosePlaced(withLayout(from), (lenses) =>
        earned({ ...from, lenses })
      ),
    };
    for (let round = 0; round < ROUNDS; round++) {
      const planned = planLenses(
        { account: withLayout(at), multiplier },
        WEEK_DAYS
      );
      const starts = new Map(
        [at.lenses, planned.once.lenses, planned.invest.lenses].map(
          (lenses) => [nameOf(lenses), lenses] as const
        )
      );
      const best = [...starts.values()]
        .map((lenses) => climb({ ...at, lenses }))
        // The first is from the present layout: another one has to beat it.
        .reduce((a, b) => (earned(b) > earned(a) * (1 + LEAST_STEP) ? b : a));
      if (!isWorth(earned(best), earned(at))) {
        return at;
      }
      at = best;
    }
    return at;
  });

  /** The Grid shapes planned for the Lenses as they lie. Best by the score of
   *  the 7 days and best for today are both played, and one that earns more
   *  than the present one is the plan. */
  type Scored = ShapePlan & Pick<WeekShapes, "goal">;
  const planOfShapes = once((from): Scored | null => {
    let best: Scored | null = null;
    let most = earned(from);
    for (const goal of ["7 days", "today"] as const) {
      const plan = planShapes(
        { account: withLayout(from), multiplier, shapes: from.shapes },
        goal
      );
      const value = earned({ ...from, squares: plan.squares });
      if (
        plan.moves.length > 0 &&
        value > most &&
        isWorth(value, earned(from))
      ) {
        best = { ...plan, goal };
        most = value;
      }
    }
    return best;
  });
  const moveShapes = (from: Layout): Layout => {
    const plan = planOfShapes(from);
    return plan === null
      ? from
      : { ...from, shapes: plan.shapes, squares: plan.squares };
  };

  const isMoved = (part: LayoutPart, before: Layout, after: Layout): boolean =>
    part === "lenses"
      ? lensMoves(before.lenses, after.lenses) > 0
      : before.shapes !== after.shapes;

  const gainsOf = (of: Layout): Gains => {
    const rate = (one: Layout) => expPerHour(withLayout(one), multiplier).value;
    return {
      atOnce: gain(rate(of), rate(present)),
      in7Days: gain(earned(of), earned(present)),
    };
  };

  /** The Lenses of a layout, with those no Script can move. */
  const allLenses = ({ lenses }: Layout): PlacedLens[] => [
    ...lenses,
    ...outside.map(({ kind }) => ({ kind, observation: null })),
  ];

  return {
    present,
    allLenses,
    earned,
    moveLenses,
    planOfShapes,
    moveShapes,
    isMoved,
    gainsOf,
    missing: (): ResearchBonus[] =>
      playForward(withLayout(present), multiplier, WEEK_HOURS).missing,
  };
};

type Planner = ReturnType<typeof plannerFor>;

const lensesOf = (
  { present, allLenses, gainsOf }: Planner,
  after: Layout
): WeekLenses => ({
  lenses: allLenses(after),
  moves: lensMoves(present.lenses, after.lenses),
  ...gainsOf(after),
});

/** The Lenses of the best layout, for the Grid shapes as they lie. */
export const planWeekLenses = (input: LensPlanInput): WeekLenses => {
  const planner = plannerFor({ ...input, shapes: [] });
  return lensesOf(planner, planner.moveLenses(planner.present));
};

const shapesOf = (
  { present, planOfShapes, gainsOf }: Planner,
  missing: ResearchBonus[]
): WeekShapes => {
  const plan = planOfShapes(present) ?? {
    shapes: [...present.shapes],
    squares: [...present.squares],
    moves: [],
    asPlanned: true,
    proven: true,
    shortest: true,
    goal: "7 days" as const,
  };
  return {
    ...plan,
    missing,
    ...gainsOf({ ...present, squares: plan.squares }),
  };
};

/** The Grid shapes of the best layout, for the Lenses as they lie. */
export const planWeekShapes = (input: ShapePlanInput): WeekShapes => {
  const planner = plannerFor(input);
  return shapesOf(planner, planner.missing());
};

/**
 * The best layout that the two jobs can place, and the Runs that do: each step
 * is what the job plans for the layout the one before leaves, so playing them
 * once in this order ends there. The Lenses go first or the Grid shapes do, and
 * the shortest way to the most Research EXP, within the least gain worth a
 * move, is the plan.
 */
export const planWeek = (
  input: ShapePlanInput,
  mostRuns = MOST_RUNS
): WeekPlan => {
  const planner = plannerFor(input);
  const { present, allLenses, earned, moveLenses, moveShapes, isMoved } =
    planner;
  const missing = planner.missing();

  type Way = { at: Layout; order: LayoutPart[] };
  const waysFrom = (first: LayoutPart): Way[] => {
    const ways: Way[] = [];
    let at = present;
    let part = first;
    while (ways.length < mostRuns) {
      const next = part === "lenses" ? moveLenses(at) : moveShapes(at);
      if (!isMoved(part, at, next)) {
        break;
      }
      at = next;
      ways.push({ at, order: [...(ways.at(-1)?.order ?? []), part] });
      part = part === "lenses" ? "shapes" : "lenses";
    }
    return ways;
  };
  const ways = LAYOUT_PARTS.flatMap(waysFrom);
  const most = Math.max(0, ...ways.map(({ at }) => earned(at)));
  const [best = { at: present, order: [] }] = ways
    .filter(({ at }) => earned(at) >= most - LEAST_GAIN * earned(present))
    .sort(
      (a, b) => a.order.length - b.order.length || earned(b.at) - earned(a.at)
    );
  return {
    lenses: lensesOf(planner, moveLenses(present)),
    shapes: shapesOf(planner, missing),
    whole: {
      lenses: allLenses(best.at),
      shapes: [...best.at.shapes],
      squares: [...best.at.squares],
      order: best.order,
      ...planner.gainsOf(best.at),
    },
    missing,
  };
};
