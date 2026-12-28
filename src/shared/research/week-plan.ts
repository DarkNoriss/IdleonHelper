/**
 * The best layout (#781, ADR 0113): the Lenses and the Grid shapes that earn
 * the most Research EXP in the 7 days from a Save, placed once and left alone,
 * with the Insight that grows on the way. The alert, the page and both Scripts
 * take it from here. One search takes a second or more, so it belongs in a
 * worker (ADR 0014).
 */
import type { GridShape, GridSquare } from "@/types/research";
import {
  LAYOUT_LIMIT,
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
import { planShapes, type ShapePlan, type ShapePlanInput } from "./shape-plan";
import { OBSERVATIONS } from "./tables";

/** How far ahead the best layout looks. */
export const WEEK_DAYS = 7;
const WEEK_HOURS = WEEK_DAYS * 24;
/** The least gain that a step of the search goes on for. A smaller one would
 *  cost a drag for nothing. */
const LEAST_STEP = 1e-4;
/** How often Lenses and Grid shapes are planned in turn, and how often a plan
 *  is tried again from its own result. Two did on every account tried. */
const ROUNDS = 5;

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

export type WeekShapes = Gains & ShapePlan;

/** The parts of a layout, in the order their Scripts play them. */
export const LAYOUT_PARTS = ["lenses", "shapes"] as const;
export type LayoutPart = (typeof LAYOUT_PARTS)[number];

export type WeekLayout = Gains & {
  lenses: PlacedLens[];
  shapes: GridShape[];
  squares: GridSquare[];
  /** Only the parts whose move the gain needs. */
  parts: LayoutPart[];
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

const plannerFor = ({ account: given, multiplier, shapes }: ShapePlanInput) => {
  // The Research screen is open while anything moves: its totals are new.
  const { counted: _, ...account } = given;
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
  const moveLenses = (from: Layout): Layout => {
    let at: Layout = {
      ...from,
      lenses: withLoosePlaced(withLayout(from), (lenses) =>
        earned({ ...from, lenses })
      ),
    };
    for (let round = 0; round < ROUNDS; round++) {
      const planned = planLenses(
        { account: withLayout(at), multiplier },
        LAYOUT_LIMIT,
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
  };

  /** The Grid shapes planned for the Lenses as they lie. Best by the score of
   *  the 7 days and best for today are both played, and one that earns more
   *  than the present one is the plan. */
  const planOfShapes = (from: Layout): ShapePlan | null => {
    let best: ShapePlan | null = null;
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
        best = plan;
        most = value;
      }
    }
    return best;
  };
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

  return {
    present,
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
  { present, gainsOf }: Planner,
  after: Layout
): WeekLenses => ({
  lenses: [...after.lenses],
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
 * The best layout, Lenses and Grid shapes planned in turn until neither has a
 * move left. One part alone is the plan when the other then has none: so a part
 * is named only when the gain needs it, and nothing moves twice.
 */
export const planWeek = (input: ShapePlanInput): WeekPlan => {
  const planner = plannerFor(input);
  const { present, earned, moveLenses, moveShapes, isMoved, gainsOf } = planner;
  const missing = planner.missing();

  const lensesAlone = moveLenses(present);
  const shapes = shapesOf(planner, missing);
  let best = lensesAlone;
  for (let round = 0; round < ROUNDS; round++) {
    const next = moveShapes(best);
    if (!isMoved("shapes", best, next)) {
      break;
    }
    best = moveLenses(next);
  }
  if (shapes.moves.length > 0) {
    const alone: Layout = {
      ...present,
      shapes: shapes.shapes,
      squares: shapes.squares,
    };
    if (
      !isMoved("lenses", alone, moveLenses(alone)) &&
      earned(best) < earned(alone) + LEAST_GAIN * earned(present)
    ) {
      best = alone;
    }
  }
  return {
    lenses: lensesOf(planner, lensesAlone),
    shapes,
    whole: {
      lenses: [...best.lenses],
      shapes: [...best.shapes],
      squares: [...best.squares],
      parts: LAYOUT_PARTS.filter((part) => isMoved(part, present, best)),
      ...gainsOf(best),
    },
    missing,
  };
};
