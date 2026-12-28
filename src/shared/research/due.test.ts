import { describe, expect, it } from "bun:test";
import {
  type LastRuns,
  type DuePlan,
  type DueSave,
  decideDue,
  layoutBasis,
  type News,
  nextLook,
  settle,
  type Verdict,
} from "./due";
import { owned, type ResearchAccount } from "./rules";
import { KNOWN, RESEARCH, withSquares } from "./testing/known-account";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** The game's clock at the Save, in seconds; the app looks a minute later. */
const CLOCK = 1_800_000_000;
const SAVED = CLOCK * 1000;
const NOW = SAVED + MINUTE;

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
    clock: CLOCK,
    account: {
      ...KNOWN,
      bonuses: { ...KNOWN.bonuses, ...KNOWN_ONES },
      ...account,
    },
  },
  shapes: RESEARCH.shapes.slice(0, 5),
  rollsLeft: 8,
  secondsToReset: 7200,
  reach: new Map([
    [26, true],
    [27, true],
    [28, true],
  ]),
  ...rest,
});

const plan = (edit: Partial<Extract<DuePlan, object>> = {}): DuePlan => ({
  invest: { moves: 12 },
  shapes: { moves: [1, 2] },
  buys: { buys: [{ square: 48 }], passedOver: [] },
  ...edit,
});

const runs = (edit: Partial<LastRuns> = {}): LastRuns => ({
  character: 2,
  plan: { at: NOW - HOUR, basis: layoutBasis(save())! },
  outOfView: [],
  settled: {},
  ...edit,
});

const decide = (
  of: DueSave = save(),
  { by = plan(), from = null }: { by?: DuePlan; from?: LastRuns | null } = {},
  now = NOW
) => decideDue({ save: of, plan: by, lastRuns: from, now });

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

  it("leaves out one that did not come into view, until the reset by the game's clock", () => {
    const until = (CLOCK + 7200) * 1000;
    const hidden = (observations: number[]) => ({
      from: runs({
        outOfView: observations.map((observation) => ({ observation, until })),
      }),
    });
    expect(trip(save(), hidden([26])).why).toMatchObject({
      observations: [27, 28],
    });
    expect(trip(save(), hidden([26, 27, 28]))).toEqual({
      due: false,
      why: { kind: "outOfView", observations: [26, 27, 28] },
    });
    // Our clock is past the reset, the game's is not: the rolls are the old ones.
    const late = until + HOUR;
    expect(trip(save(), hidden([26, 27, 28]), late).due).toBe(false);
    const after = save();
    const next = {
      ...after,
      saved: { ...after.saved!, clock: CLOCK + 7200 },
      secondsToReset: 86_400,
    };
    expect(trip(next, hidden([26, 27, 28]), late).due).toBe(true);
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
    expect(buy(save({ squares: spent }), { by: "pending" })).toEqual({
      due: false,
      why: { kind: "noPoint" },
    });
  });

  it("are not when what is left does nothing yet, or everything is bought", () => {
    const none = (passedOver: unknown[]) => ({
      by: plan({ buys: { buys: [], passedOver } }),
    });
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
});

describe("the layout", () => {
  const both = (...args: Parameters<typeof decide>) => {
    const { lenses, shapes } = decide(...args);
    return [lenses, shapes];
  };

  it("is due before any plan was carried out, with a move worth making", () => {
    expect(both()).toEqual([
      { due: true, why: { kind: "moves", moves: 12, since: "first" } },
      { due: true, why: { kind: "moves", moves: 2, since: "first" } },
    ]);
    const still = { by: plan({ invest: { moves: 0 }, shapes: { moves: [] } }) };
    expect(both(save(), still)).toEqual([
      { due: false, why: { kind: "noMove" } },
      { due: false, why: { kind: "noMove" } },
    ]);
  });

  it("is due again 24 hours after the last plan, not before", () => {
    const at = NOW - HOUR;
    const why = { kind: "planned", at, until: at + 24 * HOUR } as const;
    const from = runs();
    expect(both(save(), { from })).toEqual([
      { due: false, why },
      { due: false, why },
    ]);
    // Whatever the plan shown now says, or if there is none yet.
    expect(both(save(), { from, by: "pending" })[0]!.why).toEqual(why);
    expect(both(save(), { from }, at + 24 * HOUR - 1)[0]!.due).toBe(false);
    expect(both(save(), { from }, at + 24 * HOUR)[0]).toEqual({
      due: true,
      why: { kind: "moves", moves: 12, since: "day" },
    });
  });

  it("is due earlier with a new level, square, Lens, shape or Observation", () => {
    const since = (of: DueSave) => both(of, { from: runs() })[0];
    const news = (...parts: News[]): Verdict => ({
      due: true,
      why: { kind: "moves", moves: 12, since: parts },
    });
    expect(since(save({ level: 69 }))).toEqual(news("level"));
    expect(
      since(save({ squares: withSquares(KNOWN, { 48: { level: 1 } }).squares }))
    ).toEqual(news("square"));
    expect(
      since(
        save({
          lenses: [
            ...KNOWN.lenses,
            { kind: "magnifyingGlass", observation: null },
          ],
        })
      )
    ).toEqual(news("lens"));
    expect(
      since(
        save({
          lenses: KNOWN.lenses.map((lens, slot) =>
            slot === 5 ? { ...lens, observation: null } : lens
          ),
        })
      )
    ).toEqual(news("looseLens"));
    expect(since(save({}, { shapes: RESEARCH.shapes.slice(0, 6) }))).toEqual(
      news("shape")
    );
    expect(since(save({ observations: allFound }))).toEqual(
      news("observation")
    );
  });

  it("is not due for an older Save that does not show the last buys yet", () => {
    const from = runs({ plan: { at: NOW, basis: layoutBasis(save())! } });
    const older = save({
      squares: withSquares(KNOWN, { 129: { level: 0 } }).squares,
    });
    expect(both(older, { from })[0]!.due).toBe(false);
  });

  it("is not known to be due while the plan is on its way, or without one", () => {
    const unknown = (kind: "planning" | "noPlan") => ({
      due: null,
      why: { kind },
    });
    expect(both(save(), { by: "pending" })[0]).toEqual(unknown("planning"));
    expect(both(save(), { by: "failed" })[1]).toEqual(unknown("noPlan"));
    expect(decide(save(), { by: "pending" }).buy).toEqual(unknown("planning"));
  });

  it("is due for the first Lens, which the Save lacks until the screen is opened", () => {
    const none = save({ lenses: [] });
    const { lenses } = decide(none, { by: "pending" });
    expect(lenses).toEqual({ due: true, why: { kind: "firstLens" } });
    // The screen was opened, and the Save does not show the Lens yet.
    const lensRan = settle("lenses", {
      found: "nothing",
      save: none,
      plan: null,
      now: NOW,
    });
    const from = runs({ plan: null, settled: { lenses: lensRan } });
    expect(decide(none, { from }).lenses.due).toBe(false);
    expect(decide(save(), { from }).lenses.due).toBe(true);
  });

  it("waits for the first Grid shape", () => {
    const { shapes } = decide(save({}, { shapes: [] }));
    expect(shapes).toEqual({ due: false, why: { kind: "noShape" } });
  });
});

describe("a job that found nothing to do, or that the screen contradicted", () => {
  const ran = (
    job: "observations" | "buy" | "lenses" | "shapes",
    planAt: LastRuns["plan"] = null
  ) =>
    runs({
      plan: planAt,
      settled: {
        [job]: settle(job, {
          found: "contradicted",
          save: save(),
          plan: planAt,
          now: NOW,
        }),
      },
    });
  const plannedAt = (at: number) => ({ at, basis: layoutBasis(save())! });

  it("is not due again for the same Save", () => {
    for (const job of ["observations", "buy", "lenses", "shapes"] as const) {
      const verdicts = decide(save(), { from: ran(job) }, NOW + HOUR);
      expect(verdicts[job]).toEqual({
        due: false,
        why: {
          kind: "settled",
          found: "contradicted",
          until: NOW + 24 * HOUR,
        },
      });
      const others = Object.entries(verdicts).filter(([name]) => name !== job);
      expect(others.every(([, { due }]) => due === true)).toBe(true);
    }
  });

  it("is once the Save changes in what it depends on, and only then", () => {
    const insight = save({
      exp: KNOWN.exp + 1000,
      observations: KNOWN.observations.map((one) => ({
        ...one,
        insightExp: one.insightExp + 1,
      })),
    });
    const moved = save({
      lenses: KNOWN.lenses.map((lens, i) =>
        i === 0 ? { ...lens, observation: null } : lens
      ),
    });
    const fewer = save({}, { rollsLeft: 7 });
    const due = (
      job: "observations" | "buy" | "lenses" | "shapes",
      of: DueSave
    ) => decide(of, { from: ran(job) })[job].due;
    expect(due("lenses", insight)).toBe(false);
    expect(due("lenses", moved)).toBe(true);
    expect(due("shapes", moved)).toBe(true);
    expect(due("observations", moved)).toBe(false);
    expect(due("observations", fewer)).toBe(true);
    expect(due("buy", fewer)).toBe(false);
    expect(due("buy", save({ level: 69 }))).toBe(true);
  });

  it("is with the next daily plan", () => {
    const due = (from: LastRuns, now: number) =>
      decide(save(), { from }, now).buy.due;
    const early = ran("buy", plannedAt(NOW - HOUR));
    expect(due(early, NOW + 23 * HOUR - 1)).toBe(false);
    expect(due(early, NOW + 23 * HOUR)).toBe(true);
    // The plan made then does not bring it back.
    const again = { ...early, plan: plannedAt(NOW + 23 * HOUR) };
    expect(due(again, NOW + 23 * HOUR + MINUTE)).toBe(true);
    // That plan was due when it ran, so the next one is a day later.
    const late = ran("buy", plannedAt(NOW - 30 * HOUR));
    expect(due(late, NOW + HOUR)).toBe(false);
    expect(due(late, NOW + 24 * HOUR)).toBe(true);
  });

  it("a trip is with the new rolls after the reset, also when there are as many", () => {
    const next = save({}, { secondsToReset: 80_000 });
    const after = { ...next, saved: { ...next.saved!, clock: CLOCK + 7200 } };
    const from = ran("observations");
    expect(decide(after, { from }, NOW + 2 * HOUR).observations.due).toBe(true);
  });
});

describe("what the last Runs left", () => {
  it("does not count for another character", () => {
    const from = runs({
      character: 5,
      settled: {
        buy: settle("buy", {
          found: "nothing",
          save: save(),
          plan: null,
          now: NOW,
        }),
      },
    });
    const { lenses, buy } = decide(save(), { from });
    expect([lenses.due, buy.due]).toEqual([true, true]);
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

describe("the next look", () => {
  const inMinutes = (of: DueSave, from: LastRuns | null = null, now = NOW) =>
    (nextLook({ save: of, receivedAt: SAVED, lastRuns: from, now }) - now) /
    MINUTE;
  /** The daily plan ends, or the reset comes, this many minutes from NOW. */
  const plannedFor = (minutes: number) =>
    runs({
      plan: {
        at: NOW - 24 * HOUR + minutes * MINUTE,
        basis: layoutBasis(save())!,
      },
    });
  const resetIn = (minutes: number, account: Partial<ResearchAccount> = {}) =>
    save(account, { secondsToReset: (minutes + 1) * 60 });

  it("is in 60 minutes when nothing comes before", () => {
    expect(inMinutes(save())).toBe(60);
    expect(inMinutes({ ...save(), saved: null })).toBe(60);
    expect(inMinutes(save({ level: 0 }))).toBe(60);
  });

  it("is at the end of the 24 hours, or at the reset, when that is earlier", () => {
    expect(inMinutes(save(), plannedFor(40))).toBe(40);
    expect(inMinutes(resetIn(30))).toBe(30);
    expect(inMinutes(resetIn(30), plannedFor(40))).toBe(30);
    expect(inMinutes(resetIn(50), plannedFor(40))).toBe(40);
  });

  it("counts the seconds to the reset by our clock, however late the game's is", () => {
    const { saved, ...rest } = resetIn(30);
    const late = { ...rest, saved: { ...saved!, clock: CLOCK - 43 * 60 } };
    expect(inMinutes(late)).toBe(30);
  });

  it("minds the reset only when an Observation is missing that can be reached", () => {
    expect(inMinutes(resetIn(30, { observations: allFound }))).toBe(60);
    const no = new Map([26, 27, 28].map((o) => [o, false]));
    expect(inMinutes({ ...resetIn(30), reach: no })).toBe(60);
  });

  it("is never under 1 minute", () => {
    expect(inMinutes(save(), plannedFor(0.5))).toBe(1);
    // The reset has come by now, and a Save that shows it is on its way.
    expect(inMinutes(resetIn(-3))).toBe(1);
  });

  it("does not come every minute for a Save that stays old", () => {
    expect(inMinutes(resetIn(-10))).toBe(60);
    expect(inMinutes(save(), plannedFor(-10))).toBe(60);
  });

  it("is in 5 minutes while an owned Lens is not in the Save", () => {
    const fewer = save({ lenses: KNOWN.lenses.slice(0, 5) });
    expect(inMinutes(fewer)).toBe(5);
    expect(inMinutes(fewer, plannedFor(2))).toBe(2);
  });
});

describe("what is left to the player, and what the screen says", () => {
  const all = { observations: true, buy: true, lenses: true, shapes: true };
  const with_ = (edit: Partial<Parameters<typeof decideDue>[0]>) =>
    decideDue({
      save: save(),
      plan: plan(),
      lastRuns: null,
      now: NOW,
      ...edit,
    });

  it("a job switched off is never due, and the others are as before", () => {
    const off = with_({ switches: { ...all, lenses: false } });
    expect(off).toEqual({
      ...with_({}),
      lenses: { due: false, why: { kind: "off" } },
    });
  });

  it("a rate off the formula stops the layout only", () => {
    expect(with_({ isFormulaOff: true })).toEqual({
      ...with_({}),
      lenses: { due: false, why: { kind: "formulaOff" } },
      shapes: { due: false, why: { kind: "formulaOff" } },
    });
  });

  it("points only the screen shows are looked at once, and then counted", () => {
    const unread = { bonuses: KNOWN.bonuses };
    const buy = (hiddenPoints: number | null) =>
      with_({ save: save(unread, { hiddenPoints }) }).buy;
    expect(buy(null)).toEqual({ due: true, why: { kind: "pointsOnScreen" } });
    // Minus the 11 that the formula gives without them.
    const { pointsLeft } = owned(save(unread).saved!.account).value;
    expect(buy(-pointsLeft)).toEqual({ due: false, why: { kind: "noPoint" } });
    expect(buy(2 - pointsLeft)).toMatchObject({ due: true });
  });
});
