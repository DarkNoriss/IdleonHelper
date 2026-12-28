/**
 * Where the Grid shapes should lie for some Lenses, and the moves that take
 * them there (#414). Scored as the Lenses are: the Research EXP per hour now,
 * plus what the Insight gained per hour is worth over the days ahead. The best
 * layout over 7 days is made of it (ADR 0113). Pure and on plain data, for a
 * worker (ADR 0014).
 */
import type { GridShape, GridSquare } from "@/types/research";
import { insightWorth, LEAST_GAIN, type LensPlanInput } from "./lens-plan";
import {
  expPerHour,
  insightPerHour,
  lensSum,
  type ResearchBonus,
  squareBonus,
} from "./rules";
import {
  findMoves,
  MOVE_LIMIT,
  percentOf,
  plannedOwners,
  type ShapeMove,
} from "./shape-moves";
import { distance, type TouchSet, touchSets } from "./shape-places";
import { touchedSquares } from "./shapes";
import { EXP_SQUARES, type Point } from "./tables";

export type ShapePlanInput = LensPlanInput & {
  /** Where the owned Grid shapes lie, by number. */
  shapes: readonly GridShape[];
};

/** Layouts one search values before it settles for the best so far. A count,
 *  not a time: the same input gives the same plan anywhere. */
export const SHAPE_LAYOUT_LIMIT = 20_000;

export type ShapePlan = {
  /** Where every shape lies after the moves. */
  shapes: GridShape[];
  /** The Grid squares with their owners after the moves. */
  squares: GridSquare[];
  /** In order; none when nothing is worth a move. */
  moves: ShapeMove[];
  /** The change of Research EXP per hour at once, as a share, with the
   *  planned Lenses; null when nothing is earned now. */
  atOnce: number | null;
  /** Every shared square ends with its planned shape. If not, `squares` and
   *  the gain are what the best order ends with. */
  asPlanned: boolean;
  /** False when the search for the places stopped at its limit. */
  proven: boolean;
  /** False when the search for the moves did: fewer may do. */
  shortest: boolean;
  /** Bonuses counted as 0 that the score rests on. */
  missing: ResearchBonus[];
};

// ── The score ───────────────────────────────────────────────────────────────

type Score = {
  of: (squares: readonly GridSquare[]) => number;
  /** False when a search for what Insight is worth stopped at its limit. */
  proven: boolean;
};

/** What a search looks for: the score over 7 days, or today's EXP alone. */
export type ShapeGoal = "7 days" | "today";

/** The score of the account with other owners of its Grid squares. What
 *  Insight is worth is worked out once, for the present owners. It then grows
 *  with the Research multiplier and with square 93, which gives a level of
 *  Insight its EXP. */
export const scoreOf = (
  { account, multiplier }: LensPlanInput,
  goal: ShapeGoal
): Score => {
  if (goal === "today") {
    return {
      of: (squares) => expPerHour({ ...account, squares }, multiplier).value,
      proven: true,
    };
  }
  const { worth, proven } = insightWorth({ account, multiplier }, 7);
  const measure = (squares: readonly GridSquare[]) => {
    const placed = { ...account, squares };
    const rate = expPerHour(placed, multiplier).value;
    const lenses = lensSum(placed).value;
    return {
      rate,
      perLevel:
        lenses > 0 ? (rate / lenses) * squareBonus(placed, 93).value : 0,
      later: insightPerHour(placed).value.reduce(
        (total, insight, o) => total + insight * (worth[o] ?? 0),
        0
      ),
    };
  };
  const now = measure(account.squares);
  const of = (squares: readonly GridSquare[]): number => {
    const { rate, perLevel, later } = measure(squares);
    return rate + later * (now.perLevel > 0 ? perLevel / now.perLevel : 1);
  };
  return { of, proven };
};

// ── The search ──────────────────────────────────────────────────────────────

/** A set of up to 63 Grid squares, by their bits in two 32 bit numbers. */
type Bits = readonly [number, number];

const bitsOf = (
  squares: readonly number[],
  order: ReadonlyMap<number, number>
): Bits => {
  let [low, high] = [0, 0];
  for (const square of squares) {
    const at = order.get(square);
    if (at !== undefined) {
      if (at < 31) {
        low |= 1 << at;
      } else {
        high |= 1 << (at - 31);
      }
    }
  }
  return [low, high];
};

const countBits = (bits: number): number => {
  let left = bits;
  let count = 0;
  for (; left !== 0; count++) {
    left &= left - 1;
  }
  return count;
};

const within = (a: Bits, b: Bits): boolean =>
  (a[0] & ~b[0]) === 0 && (a[1] & ~b[1]) === 0;

const without = (a: Bits, b: Bits): Bits => [a[0] & ~b[0], a[1] & ~b[1]];

/** The order in which the search gives shapes their squares. */
const strongestFirst = (a: number, b: number): number =>
  percentOf(b) - percentOf(a) || a - b;

/** A place worth trying for one shape, by what the search looks at. */
type Choice = {
  /** The squares it raises the score with. */
  counted: Bits;
  /** The squares boosted today that the score does not see. */
  kept: Bits;
  /** The shape stays where it lies. */
  stays: boolean;
};

/** Equal layouts are settled by these shares of the score: first the squares
 *  boosted today, then the shapes that move. All of them together stay under
 *  a ten-millionth, so they never buy Research EXP away. */
const KEPT_SHARE = 1e-9;
const MOVE_SHARE = 1e-11;

/** The choices of one shape, without those that another one beats. */
const choicesOf = (
  sets: readonly TouchSet[],
  present: readonly number[],
  counted: ReadonlyMap<number, number>,
  kept: ReadonlyMap<number, number>
): Choice[] => {
  const choice = (squares: readonly number[], stays: boolean): Choice => ({
    counted: bitsOf(squares, counted),
    kept: bitsOf(squares, kept),
    stays,
  });
  const stay = choice(present, true);
  const byName = new Map<string, Choice>();
  for (const { squares } of sets) {
    const one = choice(squares, false);
    byName.set(`${one.counted} ${one.kept}`, one);
  }
  const size = (one: Choice): number =>
    [...one.counted, ...one.kept].reduce(
      (sum, bits) => sum + countBits(bits),
      0
    );
  const best = [stay];
  for (const one of [...byName.values()].sort((a, b) => size(b) - size(a))) {
    if (
      !best.some(
        (other) =>
          within(one.counted, other.counted) && within(one.kept, other.kept)
      )
    ) {
      best.push(one);
    }
  }
  return best;
};

type Layout = { choices: (Choice | null)[]; proven: boolean };

/**
 * The best choice for every shape, when each shared square goes to the shape
 * with the larger bonus: so the strongest shape is placed first and keeps what
 * it touches. A branch is left out when it cannot beat the best so far even
 * with every free square boosted by the strongest shape that can reach it.
 */
const search = (
  choices: readonly (readonly Choice[])[],
  value: (percents: readonly number[]) => number,
  countedSquares: number,
  limit: number
): Layout => {
  const order = choices.map((_, shape) => shape).sort(strongestFirst);
  const size = countedSquares;
  const has = ([low, high]: Bits, at: number): boolean =>
    ((at < 31 ? low >> at : high >> (at - 31)) & 1) === 1;
  /** The most each square can still get from the shapes from `k` on. */
  const reach = order.map((_, k) =>
    Array.from({ length: size }, (_, at) =>
      Math.max(
        0,
        ...order
          .slice(k)
          .filter((shape) =>
            choices[shape]!.some((one) => has(one.counted, at))
          )
          .map(percentOf)
      )
    )
  );
  const known = new Map<string, number>();
  let tried = 0;
  const valueOf = (percents: readonly number[]): number => {
    const name = percents.join();
    let found = known.get(name);
    if (found === undefined) {
      found = value(percents);
      known.set(name, found);
    }
    return found;
  };
  const most = Math.max(
    0,
    ...choices.flatMap((some) =>
      some.map((one) => countBits(one.kept[0]) + countBits(one.kept[1]))
    )
  );

  const picked: (Choice | null)[] = choices.map(() => null);
  let best = { value: -1, choices: [...picked] };
  let proven = true;
  const go = (
    k: number,
    percents: readonly number[],
    kept: Bits,
    moves: number
  ) => {
    const shape = order[k];
    if (shape === undefined) {
      const total =
        valueOf(percents) *
        (1 +
          KEPT_SHARE * (countBits(kept[0]) + countBits(kept[1])) -
          MOVE_SHARE * moves);
      if (total > best.value) {
        best = { value: total, choices: [...picked] };
      }
      return;
    }
    const mine = percentOf(shape);
    const seen = new Map<string, { one: Choice; percents: number[] }>();
    for (const one of choices[shape]!) {
      const after = percents.map((percent, at) =>
        percent === 0 && has(one.counted, at) ? mine : percent
      );
      const name = `${after.join()} ${one.kept[0] & ~kept[0]},${one.kept[1] & ~kept[1]}`;
      // The first is the present place, which no other with the same beats.
      if (!seen.has(name)) {
        seen.set(name, { one, percents: after });
      }
    }
    const next = [...seen.values()]
      .map((branch) => {
        tried++;
        return { ...branch, value: valueOf(branch.percents) };
      })
      .sort((a, b) => b.value - a.value);
    for (const { one, percents: after } of next) {
      const both: Bits = [kept[0] | one.kept[0], kept[1] | one.kept[1]];
      const left = order.length - k - 1;
      const bound =
        valueOf(
          left === 0
            ? after
            : after.map((percent, at) =>
                percent === 0 ? reach[k + 1]![at]! : percent
              )
        ) *
        (1 +
          KEPT_SHARE * (countBits(both[0]) + countBits(both[1]) + left * most) -
          MOVE_SHARE * (moves + (one.stays ? 0 : 1)));
      if (bound <= best.value) {
        continue;
      }
      if (tried > limit && best.value >= 0) {
        proven = false;
        return;
      }
      picked[shape] = one;
      go(k + 1, after, both, moves + (one.stays ? 0 : 1));
      picked[shape] = null;
    }
  };
  go(
    0,
    Array.from({ length: size }, () => 0),
    [0, 0],
    0
  );
  return { choices: best.choices, proven };
};

/** A place for every shape that moves: of those that give what was chosen,
 *  the one with the fewest squares shared with another shape, which can cost
 *  a step, then the one that boosts the most bought squares, then the nearest. */
const settlePlaces = (
  { account: { squares }, shapes }: ShapePlanInput,
  chosen: readonly (Choice | null)[],
  sets: readonly (readonly TouchSet[])[],
  counted: ReadonlyMap<number, number>,
  kept: ReadonlyMap<number, number>
): GridShape[] => {
  const to = [...shapes];
  const bought = (on: readonly number[]): number[] =>
    on.filter((square) => (squares[square]?.level ?? 0) >= 1);
  const moving = chosen.flatMap((one, shape) =>
    one && !one.stays ? [{ one, shape }] : []
  );
  const settled = new Map(
    shapes.flatMap((place, shape) =>
      moving.some((other) => other.shape === shape)
        ? []
        : [[shape, new Set(bought(touchedSquares(shape, place)))]]
    )
  );
  for (const { one, shape } of moving.sort((a, b) =>
    strongestFirst(a.shape, b.shape)
  )) {
    // What a stronger shape touches is not this one's, so it does not matter
    // whether it touches that too.
    const stronger = new Set(
      [...settled].flatMap(([other, on]) =>
        strongestFirst(other, shape) < 0 ? [...on] : []
      )
    );
    const [hidesCounted, hidesKept] = [counted, kept].map((order) =>
      bitsOf([...stronger], order)
    ) as [Bits, Bits];
    const nameOf = (raises: Bits, keeps: Bits): string =>
      `${without(raises, hidesCounted)} ${without(keeps, hidesKept)}`;
    const wanted = nameOf(one.counted, one.kept);
    const others = new Set([...settled.values()].flatMap((on) => [...on]));
    let best: { place: Point; on: number[]; rank: number[] } | null = null;
    for (const set of sets[shape]!) {
      if (
        nameOf(bitsOf(set.squares, counted), bitsOf(set.squares, kept)) !==
        wanted
      ) {
        continue;
      }
      const on = bought(set.squares);
      const shared = on.filter((square) => others.has(square)).length;
      for (const place of set.places) {
        const rank = [shared, -on.length, distance(place, shapes[shape]!)];
        const at = best ? rank.findIndex((n, i) => n !== best!.rank[i]) : 0;
        if (best === null || (at >= 0 && rank[at]! < best.rank[at]!)) {
          best = { place, on, rank };
        }
      }
    }
    if (best) {
      to[shape] = { ...best.place, angle: shapes[shape]!.angle };
      settled.set(shape, new Set(best.on));
    }
  }
  return to;
};

const gain = (after: number, before: number): number | null =>
  before > 0 ? after / before - 1 : null;

const boostedBy = (
  squares: readonly GridSquare[],
  shape: number | null,
  index: number
): GridSquare[] =>
  squares.map((square, i) => (i === index ? { ...square, shape } : square));

/** Every shape stays where it lies. */
const stayPlan = ({
  account,
  multiplier,
  shapes,
}: ShapePlanInput): ShapePlan => ({
  shapes: [...shapes],
  squares: [...account.squares],
  moves: [],
  atOnce: expPerHour(account, multiplier).value > 0 ? 0 : null,
  asPlanned: true,
  proven: true,
  shortest: true,
  missing: [],
});

/** The Grid shape plan for the Lenses as they lie in `account`. */
export const planShapes = (
  input: ShapePlanInput,
  goal: ShapeGoal,
  { layouts = SHAPE_LAYOUT_LIMIT, moves: moveLimit = MOVE_LIMIT } = {}
): ShapePlan => {
  // The Research screen is open while shapes move: its totals are new.
  const { counted: _, ...account } = input.account;
  const { shapes, multiplier } = input;
  const { squares } = account;
  const { of: score, proven: worthProven } = scoreOf(
    { account, multiplier },
    goal
  );
  const rate = (of: readonly GridSquare[]): number =>
    expPerHour({ ...account, squares: of }, multiplier).value;
  const missing = [
    ...new Set([
      ...expPerHour(account, multiplier).missing,
      ...insightPerHour(account).missing,
    ]),
  ];
  const now = score(squares);
  const stay = (proven: boolean): ShapePlan => ({
    ...stayPlan({ account, multiplier, shapes }),
    proven,
    missing,
  });
  if (shapes.length === 0 || now <= 0) {
    return stay(true);
  }

  // An EXP square whose boost adds nothing, for want of a level or of the
  // bonus it raises, is treated as a non-EXP square.
  const strongest = shapes
    .map((_, shape) => shape)
    .reduce((a, b) => (percentOf(b) > percentOf(a) ? b : a));
  const countedList = EXP_SQUARES.filter(
    (i) =>
      score(boostedBy(squares, strongest, i)) >
      score(boostedBy(squares, null, i)) * (1 + 1e-12)
  );
  const keptList = squares.flatMap(({ level, shape }, i) =>
    level >= 1 && shape !== null && !countedList.includes(i) ? [i] : []
  );
  const numbered = (list: readonly number[]) =>
    new Map(list.map((square, at) => [square, at]));
  const counted = numbered(countedList);
  const kept = numbered(keptList);
  const sets = shapes.map(({ angle }, shape) => touchSets(shape, angle));
  const choices = shapes.map((place, shape) =>
    choicesOf(sets[shape]!, touchedSquares(shape, place), counted, kept)
  );
  const byPercent = new Map(
    shapes.map((_, shape) => [percentOf(shape), shape] as const)
  );
  const found = search(
    choices,
    (percents) =>
      score(
        squares.map((square, i) => {
          const at = counted.get(i);
          return at === undefined
            ? square
            : { ...square, shape: byPercent.get(percents[at]!) ?? null };
        })
      ),
    countedList.length,
    layouts
  );
  const proven = found.proven && worthProven;
  const to = settlePlaces(
    { account, multiplier, shapes },
    found.choices,
    sets,
    counted,
    kept
  );
  // Without a move worth making no order is searched.
  const owners = plannedOwners(squares, to);
  const ideal = score(
    squares.map((square, i) => {
      const may = owners.get(i);
      return may ? { ...square, shape: may[0] ?? null } : square;
    })
  );
  if (ideal < now * (1 + LEAST_GAIN)) {
    return stay(proven);
  }
  const played = findMoves({ squares, from: shapes, to }, score, moveLimit);
  if (score(played.squares) < now * (1 + LEAST_GAIN)) {
    return stay(proven);
  }
  return {
    shapes: to,
    squares: [...played.squares],
    moves: [...played.moves],
    atOnce: gain(rate(played.squares), rate(squares)),
    asPlanned: played.asPlanned,
    proven,
    shortest: played.shortest,
    missing,
  };
};
