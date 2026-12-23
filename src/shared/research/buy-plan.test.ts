import { describe, expect, it } from "bun:test";
import type { SquareConditions } from "@/types/research";
import { BUY_ORDER, LEAST_EXP_A_POINT, SQUARE_CONDITIONS } from "./buy-order";
import {
  type BuyPlan,
  type BuyPlanInput,
  planBuys,
  pointsToSpend,
} from "./buy-plan";
import { bestLensScore } from "./lens-plan";
import { isSquareOpen, type ResearchAccount } from "./rules";
import { EXP_SQUARES, SQUARES } from "./tables";
import { KNOWN, MULTIPLIER, withSquares } from "./testing/known-account";

const MET: SquareConditions = {
  firstCrown: true,
  loreBoss7: true,
  boat400: true,
  button: true,
  cookingMastery: true,
};
const READY: ResearchAccount = { ...KNOWN, conditions: MET };

/** The known account before it bought a Grid square, with the Lenses it had
 *  then and half of the Observations, which are planned sooner. */
const EMPTY: ResearchAccount = {
  ...READY,
  level: 30,
  squares: KNOWN.squares.map(() => ({ level: 0, shape: null })),
  lenses: KNOWN.lenses.filter(({ kind }) => kind === "magnifyingGlass"),
};

const plan = (
  account: ResearchAccount,
  points: number,
  edit: Partial<BuyPlanInput> = {},
  order = BUY_ORDER
): BuyPlan =>
  planBuys(
    {
      account,
      multiplier: MULTIPLIER,
      additiveMeasured: true,
      points,
      ...edit,
    },
    order
  );

/** The level each square ends at, in the order they are bought. */
const upTo = ({ buys }: BuyPlan): [square: number, level: number][] => [
  ...new Map(buys.map(({ square, level }) => [square, level])),
];
const squaresOf = ({ buys }: BuyPlan) => buys.map(({ square }) => square);

describe("the buys on the known Save", () => {
  it("spend its 11 points down the Buy order", () => {
    const buys = plan(READY, 11);
    expect(upTo(buys)).toEqual([
      [48, 1], // I10
      [71, 2], // L9
      [129, 4], // J6
      [189, 4], // J3
      [188, 2], // I3
      [148, 1], // I5
    ]);
    expect(buys.buys).toHaveLength(11);
    expect(buys.passedOver).toEqual([]);
    expect(buys.unknown).toEqual([]);
    expect(buys.buys.every(({ gain }) => gain === null)).toBe(true);
  });

  it("buy M6 before L6", () => {
    const { buys } = plan(READY, Infinity);
    const at = (index: number) =>
      buys.findIndex(({ square }) => square === index);
    expect(at(132)).toBeGreaterThan(0);
    expect(at(132)).toBeLessThan(at(131));
  });
});

describe("the buys from an empty grid", () => {
  const all = plan(EMPTY, Infinity);

  it("bring every square to its maximum, each legal at its turn, for 174 points", () => {
    let account = EMPTY;
    for (const { square, level } of all.buys) {
      expect(isSquareOpen(account.squares, square)).toBe(true);
      expect(level).toBe(account.squares[square]!.level + 1);
      expect(level).toBeLessThanOrEqual(SQUARES.get(square)!.maxLevel);
      account = withSquares(account, { [square]: { level } });
    }
    expect(new Map(upTo(all))).toEqual(
      new Map([...SQUARES].map(([index, { maxLevel }]) => [index, maxLevel]))
    );
    expect(all.buys).toHaveLength(174);
    expect(all.passedOver).toEqual([]);
  });

  it("need no way but the list's own", () => {
    const listed = all.buys.filter(({ why }) => why !== "exp");
    expect(listed.filter(({ wayTo }) => wayTo !== null)).toEqual([]);
  });

  it("start with square 110 while nothing measures the Additive part", () => {
    // It owns Grid shapes at this level, but none lies on a bought square.
    const { buys } = plan(EMPTY, 2, { additiveMeasured: false });
    expect(buys[0]).toMatchObject({ square: 110, why: "measures" });
    expect(buys[1]).toMatchObject({ square: 129, why: "opensMinehead" });
  });

  it("open Minehead, then take the best EXP squares while one adds 1% a point", () => {
    expect(all.buys[0]).toMatchObject({ square: 129, why: "opensMinehead" });
    const end = all.buys.findIndex(({ why }) => why === "opener");
    const best = all.buys.slice(1, end);
    // What #367's model gave: these squares bring x15.9 of the x17.4.
    expect(best.length).toBeGreaterThan(15);
    for (const index of [72, 93, 94, 52, 70]) {
      expect(best.map(({ square }) => square)).toContain(index);
    }
    for (const { gain } of best) {
      expect(gain).toBeGreaterThanOrEqual(LEAST_EXP_A_POINT);
    }
  });

  it("are a prefix of the whole list for fewer points", () => {
    const { buys } = plan(EMPTY, 9);
    expect(buys).toEqual(all.buys.slice(0, 9));
  });
});

describe("an EXP square", () => {
  const account = withSquares(READY, {
    52: { level: 0 },
    72: { level: 0 },
    71: { level: 0 },
    92: { level: 0 },
    94: { level: 0 },
    93: { level: 0 },
  });
  const score = (of: ResearchAccount) =>
    bestLensScore({ account: of, multiplier: MULTIPLIER }).value;

  it("is chosen by its gain for a point, with the way's points counted", () => {
    const [first] = plan(account, 1).buys;
    expect(first!.why).toBe("exp");
    // No single level of an open EXP square gives more.
    for (const index of EXP_SQUARES) {
      const { level } = account.squares[index]!;
      if (
        isSquareOpen(account.squares, index) &&
        level < SQUARES.get(index)!.maxLevel
      ) {
        const more = withSquares(account, { [index]: { level: level + 1 } });
        const lens = { 72: "kaleidoscope", 91: "opticalMonocle" } as const;
        const kind = lens[index as 72 | 91];
        const lenses = kind
          ? [...more.lenses, { kind, observation: null }]
          : more.lenses;
        expect(first!.gain!).toBeGreaterThanOrEqual(
          score({ ...more, lenses }) / score(account) - 1 - 1e-9
        );
      }
    }
  });

  it("behind unbought squares takes the way first, and names what it is for", () => {
    // M10 is behind M9 and L10, and M9 behind M8 and L9.
    const only = [
      { exp: "best" } as const,
      { why: "rest", squares: [[71], [92]] } as const,
    ];
    const lone = withSquares(READY, {
      52: { level: 0 },
      51: { level: 0 },
      72: { level: 0 },
      92: { level: 0 },
      71: { level: 0 },
    });
    const { buys } = plan(lone, 10, {}, only);
    const first = buys.findIndex(({ square }) => square === 52);
    expect(first).toBeGreaterThan(0);
    expect(buys.slice(0, first).map(({ square }) => square)).toContain(72);
    expect(buys[0]).toMatchObject({ wayTo: 72, gain: buys[1]!.gain });
  });

  it("comes back first when a buy shortens the way to it", () => {
    // Three levels of F6 at 1.5% are worth two points of way less than 1% a
    // point, and one point of way more. G7 is an opener beside F7.
    const account = withSquares(READY, {
      105: { level: 0 },
      106: { level: 0 },
      125: { level: 0 },
      126: { level: 0 },
      127: { level: 0 },
    });
    const { buys } = plan(account, 6);
    expect(buys.map(({ square }) => square)).toEqual([
      106, 105, 125, 125, 125, 48,
    ]);
    expect(buys[0]).toMatchObject({ why: "opener", gain: null });
    expect(buys[1]).toMatchObject({ why: "exp", wayTo: 125 });
  });

  it("below 1% a point waits for its place in the Buy order", () => {
    const { buys } = plan(
      withSquares(READY, { 31: { level: 0 }, 48: { level: 1 } }),
      5
    );
    expect(buys.map(({ square }) => square).slice(0, 3)).toEqual([31, 31, 31]);
    expect(buys[0]!.why).toBe("exp");
    expect(buys[0]!.gain!).toBeLessThan(LEAST_EXP_A_POINT);
    // An opener still open comes before it.
    const opener = plan(withSquares(READY, { 31: { level: 0 } }), 2);
    expect(squaresOf(opener)).toEqual([48, 31]);
  });
});

describe("a square that does nothing yet", () => {
  it("is passed over, and its condition named", () => {
    const account = withSquares(
      { ...READY, conditions: { ...MET, loreBoss7: false, boat400: null } },
      { 105: { level: 0 }, 127: { level: 0 }, 128: { level: 0 } }
    );
    const all = plan(account, Infinity);
    expect(squaresOf(all)).not.toContain(105);
    expect(squaresOf(all)).not.toContain(127);
    expect(squaresOf(all)).not.toContain(128);
    expect(all.passedOver).toEqual([
      { square: 128, condition: "loreBoss7", known: true },
      { square: 105, condition: "boat400", known: false },
      { square: 127, condition: "loreBoss7", known: true },
    ]);
    // Its turn has not come yet.
    expect(plan(account, 0).passedOver).toEqual([]);
  });

  it("counts as not known without any word on the conditions", () => {
    const { conditions: _, ...account } = READY;
    const all = plan(
      withSquares(
        account,
        Object.fromEntries(
          [...SQUARE_CONDITIONS.keys()].map((index) => [index, { level: 0 }])
        )
      ),
      Infinity
    );
    expect(new Set(all.passedOver.map(({ square }) => square))).toEqual(
      new Set(SQUARE_CONDITIONS.keys())
    );
    expect(all.passedOver.some(({ known }) => known)).toBe(false);
  });

  it("is no EXP square to buy either", () => {
    const account = withSquares(
      { ...READY, conditions: { ...MET, button: false } },
      { 125: { level: 0 } }
    );
    const all = plan(account, Infinity);
    expect(squaresOf(all)).not.toContain(125);
    expect(all.passedOver).toContainEqual({
      square: 125,
      condition: "button",
      known: true,
    });
  });

  it("is not bought as a way either: what is behind it waits", () => {
    const all = plan(
      { ...READY, conditions: { ...MET, cookingMastery: false } },
      Infinity
    );
    expect(squaresOf(all)).not.toContain(190);
    expect(squaresOf(all)).not.toContain(210);
    expect(all.passedOver).toEqual([
      { square: 190, condition: "cookingMastery", known: true },
    ]);
  });
});

describe("a square the Buy order does not know", () => {
  it("is not bought and is named", () => {
    // 30 is a square a game update added and the player bought.
    const updated = withSquares(READY, { 30: { level: 1 } });
    const all = plan(updated, Infinity);
    expect(all.unknown).toEqual([30]);
    expect(squaresOf(all)).not.toContain(30);
    const short = plan(READY, Infinity, {}, [{ why: "rest", squares: [[48]] }]);
    expect(squaresOf(short)).toEqual([48, 48, 48, 48]);
    expect(short.unknown).toContain(129);
  });
});

describe("before the Additive part is measured", () => {
  const young = { ...EMPTY, level: 15 };

  it("square 110 comes first while no Grid shape could measure it", () => {
    const first = plan(young, 2, { additiveMeasured: false });
    expect(first.buys[0]).toMatchObject({ square: 110, why: "measures" });
    expect(first.buys[1]).toMatchObject({ square: 129 });
    expect(first.estimate).toBe(true);
    // Measured, or with a shape to move off a square in it, it takes its place
    // by its gain.
    expect(plan(young, 1).buys[0]!.square).toBe(129);
    const shaped = withSquares(young, { 90: { level: 1, shape: 0 } });
    expect(plan(shaped, 1, { additiveMeasured: false }).buys[0]!.square).toBe(
      129
    );
  });

  it("the order is an estimate, afterwards it is not", () => {
    expect(plan(READY, 1, { additiveMeasured: false }).estimate).toBe(true);
    expect(plan(READY, 1).estimate).toBe(false);
  });
});

describe("the points to spend", () => {
  it("are the formula's, and not known while missing bonuses hide them", () => {
    const spent = (levels: number) => ({
      ...EMPTY,
      squares: EMPTY.squares.map((square, i) =>
        i === 110 ? { ...square, level: levels } : square
      ),
    });
    // Level 30 alone gives 30 + 3 points.
    expect(pointsToSpend(spent(2))).toBe(31);
    expect(pointsToSpend(spent(90))).toBeNull();
  });
});
