/**
 * What the free Research Points should buy (#412, ADR 0054): the best EXP
 * squares first, then the Buy order. Pure and on plain data, for a worker
 * (ADR 0014): each EXP square is valued with the Lenses placed again for it.
 */
import type { LensKind, SquareCondition } from "@/types/research";
import {
  BUY_ORDER,
  type BuyReason,
  type BuyStep,
  LEAST_EXP_A_POINT,
  MEASURING_SQUARE,
  SQUARE_CONDITIONS,
} from "./buy-order";
import { bestLensScore, type LensPlanInput } from "./lens-plan";
import {
  expPerHour,
  insightPerHour,
  isSquareOpen,
  owned,
  type ResearchAccount,
  type ResearchBonus,
} from "./rules";
import { ALL_GRID_SQUARE, COLUMNS, EXP_SQUARES, SQUARES } from "./tables";

export type BuyPlanInput = LensPlanInput & {
  /** Whether `multiplier` rests on a measured Additive part. */
  additiveMeasured: boolean;
  /** How many levels to plan. A level of square 50 gives more points; those
   *  are for the next plan. */
  points: number;
};

/** One level of one Grid square, for one Research Point. */
export type Buy = {
  square: number;
  /** The level it brings the square to. */
  level: number;
  why: BuyReason | "measures" | "exp";
  /** The square it is only the way to. */
  wayTo: number | null;
  /** The Research EXP over 30 days it adds for a point, as a share. For an EXP
   *  square bought with its way or in several levels, the mean of them all.
   *  null when it gives no EXP. */
  gain: number | null;
};

export type PassedOver = {
  square: number;
  condition: SquareCondition;
  /** False when the Save does not say whether the condition is met. */
  known: boolean;
};

export type BuyPlan = {
  /** In the order to buy them. */
  buys: Buy[];
  /** Squares whose turn came, but that do nothing yet. */
  passedOver: PassedOver[];
  /** Squares the Buy order does not know, by index. They are not bought. */
  unknown: number[];
  /** The gains, and with them the order, rest on a guess of the Additive part. */
  estimate: boolean;
  /** Bonuses the gains rest on that count as 0. */
  missing: ResearchBonus[];
  /** False when a search behind a gain stopped at its limit. */
  proven: boolean;
};

/** The Research Points to spend; null when missing bonuses hide them. `hidden`
 *  is what they gave when the screen last showed the points, null before. */
export const pointsToSpend = (
  account: ResearchAccount,
  hidden: number | null = null
): number | null => {
  const { value, missing } = owned(account);
  const points =
    value.pointsLeft + (missing.length > 0 ? Math.max(0, hidden ?? 0) : 0);
  return points > 0 ? points : missing.length > 0 && hidden === null ? null : 0;
};

/** The Lens a level of these squares gives. */
const LENS_OF: ReadonlyMap<number, LensKind> = new Map([
  [72, "kaleidoscope"],
  [91, "opticalMonocle"],
]);

const levelOf = ({ squares }: ResearchAccount, index: number): number =>
  squares[index]?.level ?? 0;

const maxOf = (index: number): number => SQUARES.get(index)?.maxLevel ?? 0;

/** The account with one more level of each square named. */
const bought = (
  account: ResearchAccount,
  indexes: readonly number[]
): ResearchAccount => ({
  ...account,
  squares: account.squares.map((square, i) => ({
    ...square,
    level: square.level + indexes.filter((index) => index === i).length,
  })),
  lenses: [
    ...account.lenses,
    ...indexes.flatMap((index) => {
      const kind = LENS_OF.get(index);
      return kind === undefined ? [] : [{ kind, observation: null }];
    }),
  ],
});

const beside = (index: number): number[] => [
  index - COLUMNS,
  index + COLUMNS,
  ...(index % COLUMNS === 0 ? [] : [index - 1]),
  ...(index % COLUMNS === COLUMNS - 1 ? [] : [index + 1]),
];

/** What a square costs as a part of a way: a point, and of ways with as many
 *  points the one with more EXP squares is cheaper. */
const wayCost = (index: number): number =>
  EXP_SQUARES.includes(index) ? 1 : 1.001;

/** The squares in the Additive part, whichever gives how much. */
const ADDITIVE_SQUARES = [31, 50, 51, 90, 94, 110, 112];

/** Whether moving a Grid shape away would change the Additive part (#370). */
const canMeasure = ({ squares }: ResearchAccount): boolean =>
  ADDITIVE_SQUARES.some((index) => {
    const square = squares[index];
    return square !== undefined && square.level > 0 && square.shape !== null;
  });

export const planBuys = (
  { account: given, multiplier, additiveMeasured, points }: BuyPlanInput,
  order: readonly BuyStep[] = BUY_ORDER
): BuyPlan => {
  // The Research screen is open while squares are bought, so its totals are
  // counted anew.
  const { counted: _, ...start } = given;
  let account: ResearchAccount = start;
  const buys: Buy[] = [];
  const passedOver = new Map<number, PassedOver>();
  let proven = true;

  const listed = new Set(
    order.flatMap((step) =>
      "exp" in step ? EXP_SQUARES : step.squares.map(([index]) => index)
    )
  );
  const canGrow = (index: number): boolean =>
    listed.has(index) && levelOf(account, index) < maxOf(index);

  const conditionOf = (index: number): PassedOver | null => {
    const condition = SQUARE_CONDITIONS.get(index);
    const met = condition && (account.conditions?.[condition] ?? null);
    return condition === undefined || met === true
      ? null
      : { square: index, condition, known: met === false };
  };
  /** Whether it does nothing yet; its turn has come, so that is noted. */
  const passOver = (index: number): boolean => {
    const idle = conditionOf(index);
    if (idle !== null) {
      passedOver.set(index, idle);
    }
    return idle !== null;
  };

  /** The squares to buy before `target` can be, the first one first, for the
   *  fewest points; null when no way leads there but through a square that
   *  does nothing yet: a point cannot be taken back. */
  const wayTo = (target: number): number[] | null => {
    const costs = new Map<number, number>();
    const from = new Map<number, number>();
    const usable = new Set(
      [...listed].filter((index) => conditionOf(index) === null)
    );
    const due = [...usable].filter((index) =>
      isSquareOpen(account.squares, index)
    );
    for (const index of due) {
      costs.set(index, wayCost(index));
    }
    for (let index = due.shift(); index !== undefined; index = due.shift()) {
      for (const next of beside(index)) {
        const cost = (costs.get(index) as number) + wayCost(next);
        if (usable.has(next) && cost < (costs.get(next) ?? Infinity)) {
          costs.set(next, cost);
          from.set(next, index);
          due.push(next);
        }
      }
    }
    if (!costs.has(target)) {
      return null;
    }
    const way: number[] = [];
    for (
      let index = from.get(target);
      index !== undefined;
      index = from.get(index)
    ) {
      way.unshift(index);
    }
    return way;
  };

  const scoreOf = (of: ResearchAccount): number => {
    const score = bestLensScore({ account: of, multiplier });
    proven &&= score.proven;
    return score.value;
  };
  /** What buying the squares named adds for a point, as a share. */
  const gainOf = (now: number, indexes: readonly number[]): number =>
    now > 0
      ? (scoreOf(bought(account, indexes)) / now - 1) / indexes.length
      : 0;

  const buy = (
    square: number,
    { why, wayTo, gain }: Pick<Buy, "why" | "wayTo" | "gain">
  ) => {
    if (buys.length < points) {
      account = bought(account, [square]);
      buys.push({ square, level: levelOf(account, square), why, wayTo, gain });
    }
  };

  /** Buys a square of the list up to `to`, with the way to it. */
  const buyUpTo = (target: number, to: number, why: Buy["why"]) => {
    const buyOne = (square: number, wayTo: number | null) => {
      const gain =
        buys.length < points &&
        (EXP_SQUARES.includes(square) || square === ALL_GRID_SQUARE)
          ? gainOf(scoreOf(account), [square])
          : 0;
      buy(square, { why, wayTo, gain: gain > 0 ? gain : null });
    };
    const way = wayTo(target);
    if (way === null) {
      return;
    }
    for (const square of way) {
      buyOne(square, target);
    }
    while (levelOf(account, target) < to && buys.length < points) {
      buyOne(target, null);
    }
  };

  type Candidate = { target: number; squares: number[]; gain: number };
  /** An EXP square with the way to it, by how many levels it gets. */
  const candidatesOf = (now: number, target: number): Candidate[] => {
    const way = wayTo(target);
    if (way === null) {
      return [];
    }
    const left = maxOf(target) - levelOf(account, target);
    // A level that gives a Lens may be worth more or less than the one before.
    // Of the others each gives about the same, so one level is the best buy
    // without a way, and one or all of them with one.
    const counts = LENS_OF.has(target)
      ? Array.from({ length: left }, (_, i) => i + 1)
      : way.length === 0
        ? [1]
        : [...new Set([1, left])];
    return counts.map((count) => {
      const squares = [...way, ...Array<number>(count).fill(target)];
      return { target, squares, gain: gainOf(now, squares) };
    });
  };
  const buyCandidate = ({ target, squares, gain }: Candidate) => {
    for (const square of squares) {
      const isWay = square !== target;
      buy(square, { why: "exp", wayTo: isWay ? target : null, gain });
    }
  };
  const best = (candidates: readonly Candidate[]): Candidate | undefined =>
    candidates.reduce<Candidate | undefined>(
      (most, one) => (one.gain > (most?.gain ?? -Infinity) ? one : most),
      undefined
    );

  /** What the gains of the EXP squares hang on besides their own levels: the
   *  way to each, and the square that raises them all. */
  const expWays = (): string =>
    [
      levelOf(account, ALL_GRID_SQUARE),
      ...EXP_SQUARES.filter(
        (index) => canGrow(index) && conditionOf(index) === null
      ).map((index) => `${index}:${wayTo(index)?.length}`),
    ].join();
  /** The same when no EXP square was worth LEAST_EXP_A_POINT; null before the
   *  best ones had their turn. */
  let expSettled: string | null = null;

  const buyBestExp = () => {
    while (buys.length < points) {
      const now = scoreOf(account);
      const most = best(
        EXP_SQUARES.filter(
          (index) => canGrow(index) && conditionOf(index) === null
        ).flatMap((index) => candidatesOf(now, index))
      );
      if (most === undefined || most.gain < LEAST_EXP_A_POINT) {
        expSettled = expWays();
        return;
      }
      buyCandidate(most);
    }
  };

  /** Each is valued once: below LEAST_EXP_A_POINT a level bought changes
   *  little of what the others give. */
  const buyExpLeft = () => {
    const now = scoreOf(account);
    const ranked = EXP_SQUARES.filter(
      (index) => canGrow(index) && !passOver(index)
    )
      .map((target) => ({
        target,
        gain: best(candidatesOf(now, target))?.gain ?? 0,
      }))
      .sort((a, b) => b.gain - a.gain);
    for (const { target } of ranked) {
      buyUpTo(target, maxOf(target), "exp");
    }
  };

  if (
    !additiveMeasured &&
    !canMeasure(account) &&
    levelOf(account, MEASURING_SQUARE) === 0 &&
    canGrow(MEASURING_SQUARE)
  ) {
    buyUpTo(MEASURING_SQUARE, 1, "measures");
  }
  for (const step of order) {
    if (buys.length >= points) {
      break;
    }
    if ("exp" in step) {
      (step.exp === "best" ? buyBestExp : buyExpLeft)();
      continue;
    }
    for (const [index, to = maxOf(index)] of step.squares) {
      if (expSettled !== null && expSettled !== expWays()) {
        buyBestExp();
      }
      if (
        buys.length < points &&
        canGrow(index) &&
        levelOf(account, index) < to &&
        !passOver(index)
      ) {
        buyUpTo(index, to, step.why);
      }
    }
  }

  return {
    buys,
    passedOver: [...passedOver.values()],
    unknown: account.squares.flatMap(({ level }, index) =>
      !listed.has(index) && (level > 0 || SQUARES.has(index)) ? [index] : []
    ),
    estimate: !additiveMeasured,
    missing: [
      ...new Set([
        ...expPerHour(account, multiplier).missing,
        ...insightPerHour(account).missing,
      ]),
    ],
    proven,
  };
};
