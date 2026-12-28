import { describe, expect, it } from "bun:test";
import { type DuePlan, type DueSave, decideDue } from "./due";
import { owned, type ResearchAccount } from "./rules";
import { KNOWN, RESEARCH, withSquares } from "./testing/known-account";

/** Every bonus of Research Points and Lenses known, as the known account has
 *  them in sum: 14 Lenses and 11 points left. */
const KNOWN_ONES = {
  ...Object.fromEntries(
    [
      "minehead2",
      "minehead12",
      "minehead20",
      "event33",
      "event34",
      "event36",
      "event64",
      "companion54",
      "companion153",
      "companion153Upgraded",
      "sushi3",
      "sushi8",
      "sushi13",
      "sailing37",
      "tasks63",
      "jelly4",
      "jelly57",
      "banK",
      "banM",
      "loreBoss7",
      "mastery2",
      "mastery4",
    ].map((name) => [name, 0])
  ),
  minehead2: 4,
  sushi3: 21,
};

/** The known account at level 68 misses Observations 26, 27 and 28. */
const save = (
  account: Partial<ResearchAccount> = {},
  rest: Partial<DueSave> = {}
): DueSave => ({
  saved: {
    character: 2,
    clock: 1_800_000_000,
    account: {
      ...KNOWN,
      bonuses: { ...KNOWN.bonuses, ...KNOWN_ONES },
      ...account,
    },
  },
  shapes: RESEARCH.shapes.slice(0, 5),
  rollsLeft: 8,
  reach: new Map([
    [26, true],
    [27, true],
    [28, true],
  ]),
  ...rest,
});

const plan = (edit: Partial<Extract<DuePlan, object>> = {}): DuePlan => ({
  lenses: { moves: 12 },
  shapes: { moves: [1, 2] },
  buys: { buys: [{ square: 48 }], passedOver: [] },
  ...edit,
});

const decide = (of: DueSave = save(), by: DuePlan = plan()) =>
  decideDue({ save: of, plan: by });

const allFound = KNOWN.observations.map((one) => ({ ...one, found: true }));
const noneFound = KNOWN.observations.map((one) => ({ ...one, found: false }));

describe("an Observation trip", () => {
  const trip = (...args: Parameters<typeof decide>) =>
    decide(...args).observations;

  it("is due with a roll left and an open one missing on a map that can be reached", () => {
    expect(trip()).toEqual({
      due: true,
      why: { kind: "trip", rolls: 8, observations: [26, 27, 28] },
    });
  });

  it("is not without a roll, or with every open one found", () => {
    expect(trip(save({}, { rollsLeft: 0 }))).toEqual({
      due: false,
      why: { kind: "noRoll" },
    });
    expect(trip(save({ observations: allFound }))).toEqual({
      due: false,
      why: { kind: "allFound" },
    });
  });

  it("goes only for those whose map can be reached", () => {
    const some = new Map([
      [26, false],
      [27, true],
      [28, false],
    ]);
    expect(trip(save({}, { reach: some })).why).toMatchObject({
      observations: [27],
    });
    const no = new Map([26, 27, 28].map((o) => [o, false]));
    expect(trip(save({}, { reach: no }))).toEqual({
      due: false,
      why: { kind: "noWay", observations: [26, 27, 28] },
    });
  });

  it("is not known to be due while the rolls or the ways are not known", () => {
    expect(trip(save({}, { rollsLeft: null }))).toEqual({
      due: null,
      why: { kind: "rollsUnknown" },
    });
    expect(trip(save({}, { reach: new Map() }))).toEqual({
      due: null,
      why: { kind: "wayUnknown", rolls: 8, observations: [26, 27, 28] },
    });
  });

  it("leaves out one that did not come into view today", () => {
    const hidden = (notSeen: number[]) => save({}, { notSeen });
    expect(trip(hidden([26])).why).toMatchObject({ observations: [27, 28] });
    expect(trip(hidden([26, 27, 28]))).toEqual({
      due: false,
      why: { kind: "outOfView", observations: [26, 27, 28] },
    });
  });
});

describe("the buys", () => {
  const buy = (...args: Parameters<typeof decide>) => decide(...args).buy;
  /** A square more than the levels pay for: no point is left. */
  const spent = withSquares(KNOWN, { 48: { level: 60 } }).squares;

  it("are due with a point left and a square that can be bought", () => {
    expect(buy()).toEqual({
      due: true,
      why: { kind: "buys", count: 1 },
    });
  });

  it("are not without a point, which needs no plan to say", () => {
    expect(buy(save({ squares: spent }), "pending")).toEqual({
      due: false,
      why: { kind: "noPoint" },
    });
  });

  it("are not when what is left does nothing yet, or everything is bought", () => {
    const none = (passedOver: unknown[]) =>
      plan({ buys: { buys: [], passedOver } });
    expect(buy(save(), none([{}])).why).toEqual({ kind: "idleSquares" });
    expect(buy(save(), none([]))).toEqual({
      due: false,
      why: { kind: "allBought" },
    });
  });

  it("are not known to be due while bonuses hide the points", () => {
    const { sushi3: _, ...bonuses } = KNOWN_ONES;
    expect(
      buy(save({ squares: spent, bonuses: { ...KNOWN.bonuses, ...bonuses } }))
    ).toEqual({ due: true, why: { kind: "pointsOnScreen" } });
  });

  it("wait for the first Lens, before which the game sells nothing", () => {
    const start = {
      squares: KNOWN.squares.map((square) => ({ ...square, level: 0 })),
      lenses: KNOWN.lenses.map((lens) => ({ ...lens, observation: null })),
    };
    expect(buy(save(start))).toEqual({
      due: false,
      why: { kind: "noLensPlaced" },
    });
    expect(buy(save({ ...start, lenses: KNOWN.lenses })).due).toBe(true);
    // A square bought earlier shows that a Lens lay once.
    expect(buy(save({ lenses: start.lenses })).due).toBe(true);
  });

  it("go by the points the screen showed, once it did", () => {
    const unread = { bonuses: KNOWN.bonuses };
    const seen = (hiddenPoints: number | null) =>
      buy(save(unread, { hiddenPoints }));
    expect(seen(null)).toEqual({ due: true, why: { kind: "pointsOnScreen" } });
    // Minus the 11 that the formula gives without them.
    const { pointsLeft } = owned(save(unread).saved!.account).value;
    expect(seen(-pointsLeft)).toEqual({ due: false, why: { kind: "noPoint" } });
    expect(seen(2 - pointsLeft)).toMatchObject({ due: true });
  });
});

describe("the layout", () => {
  const both = (...args: Parameters<typeof decide>) => {
    const { lenses, shapes } = decide(...args);
    return [lenses, shapes];
  };

  it("is due while the plan has a move, whatever an earlier Run did", () => {
    expect(both()).toEqual([
      { due: true, why: { kind: "moves", moves: 12 } },
      { due: true, why: { kind: "moves", moves: 2 } },
    ]);
    const still = plan({ lenses: { moves: 0 }, shapes: { moves: [] } });
    expect(both(save(), still)).toEqual([
      { due: false, why: { kind: "noMove" } },
      { due: false, why: { kind: "noMove" } },
    ]);
  });

  it("is not known to be due while the plan is on its way, or without one", () => {
    const unknown = (kind: "planning" | "noPlan") => ({
      due: null,
      why: { kind },
    });
    expect(both(save(), "pending")[0]).toEqual(unknown("planning"));
    expect(both(save(), "failed")[1]).toEqual(unknown("noPlan"));
    expect(decide(save(), "pending").buy).toEqual(unknown("planning"));
  });

  it("is due for the first Lens, which the Save lacks until the screen is opened", () => {
    const { lenses } = decide(save({ lenses: [] }), "pending");
    expect(lenses).toEqual({ due: true, why: { kind: "firstLens" } });
  });

  it("waits for the first Grid shape", () => {
    const { shapes } = decide(save({}, { shapes: [] }));
    expect(shapes).toEqual({ due: false, why: { kind: "noShape" } });
  });
});

describe("an account that is not ready", () => {
  const kinds = (of: DueSave) =>
    Object.values(decide(of)).map(({ due, why }) => [due, why.kind]);

  it("at level 0, or at a level the Save does not give", () => {
    expect(kinds(save({ level: 0 }))).toEqual(
      Array(4).fill([false, "levelZero"])
    );
    expect(kinds({ ...save(), saved: null })).toEqual(
      Array(4).fill([null, "levelUnknown"])
    );
  });

  it("with nothing found: only the trip is due", () => {
    const start = save(
      {
        observations: noneFound,
        lenses: [],
        squares: KNOWN.squares.map((square) => ({ ...square, level: 0 })),
        level: 1,
      },
      { shapes: [], reach: new Map([[0, true]]) }
    );
    expect(kinds(start)).toEqual([
      [true, "trip"],
      [false, "noLensPlaced"],
      [false, "nothingFound"],
      [false, "noShape"],
    ]);
  });
});
