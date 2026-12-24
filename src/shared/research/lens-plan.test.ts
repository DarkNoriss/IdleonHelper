import { describe, expect, it } from "bun:test";
import type { LensKind } from "@/types/research";
import {
  assumedMultiplier,
  forecastLenses,
  insightWorth,
  LEAST_GAIN,
  lensMoves,
  planLenses,
} from "./lens-plan";
import {
  expPerHour,
  insightPerHour,
  lensesPerObservation,
  lensSum,
  openObservations,
  type OutsideMultiplier,
  type PlacedLens,
  type ResearchAccount,
} from "./rules";
import { OBSERVATIONS } from "./tables";
import { KNOWN, MULTIPLIER, rate, SCREEN_RATE } from "./testing/known-account";

const plansOf = (account: ResearchAccount, limit?: number) =>
  planLenses({ account, multiplier: MULTIPLIER }, limit);

const placesOf = (
  { lenses }: { readonly lenses: readonly PlacedLens[] },
  kind: LensKind
) =>
  lenses
    .filter((lens) => lens.kind === kind)
    .map(({ observation }) => observation)
    .sort((a, b) => (a ?? -1) - (b ?? -1));

/** What a layout earns by both rules: Research EXP per hour today, and the
 *  score of ADR 0056, from the rules and the worth of Insight. */
const earner = (account: ResearchAccount, multiplier: OutsideMultiplier) => {
  const { worth } = insightWorth({ account, multiplier });
  return (lenses: readonly PlacedLens[]): { today: number; score: number } => {
    const placed = { ...account, lenses };
    const today = expPerHour(placed, multiplier).value;
    const score = insightPerHour(placed).value.reduce(
      (total, insight, o) => total + insight * worth[o]!,
      today
    );
    return { today, score };
  };
};

const scorer = (account: ResearchAccount, multiplier: OutsideMultiplier) => {
  const earned = earner(account, multiplier);
  return (lenses: readonly PlacedLens[]): number => earned(lenses).score;
};

/** Numbers from 0 to 1, the same on every run. */
const numbers = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
  return seed / 2 ** 31;
};

/** A made-up account with few Observations found and few Lenses. */
const smallAccount = (seed: number): ResearchAccount => {
  const next = numbers(seed);
  const level = [30, 40, 70][seed % 3]!;
  // Neighbours in two rows, and two apart from them.
  const found = [0, 1, 2, 8, 9, 12].filter(() => next() < 0.85);
  const kinds: LensKind[] = [
    "magnifyingGlass",
    "magnifyingGlass",
    "opticalMonocle",
    "kaleidoscope",
    next() < 0.5 ? "opticalMonocle" : "kaleidoscope",
  ];
  const account: ResearchAccount = {
    ...KNOWN,
    level,
    exp: 0,
    observations: KNOWN.observations.map((_, o) => ({
      found: found.includes(o),
      insightLevel: Math.floor(next() * 6),
      insightExp: 0,
    })),
    lenses: [],
  };
  // The present layout fits as the game's own would.
  const lenses: PlacedLens[] = [];
  for (const kind of kinds) {
    const observation = found[Math.floor(next() * found.length)] ?? null;
    const full =
      lenses.filter((lens) => lens.observation === observation).length >=
      lensesPerObservation(level);
    lenses.push({ kind, observation: full ? null : observation });
  }
  return { ...account, lenses };
};

/** Every way to put the account's Lenses on its found, open Observations. */
const everyLayout = function* (
  account: ResearchAccount
): Generator<PlacedLens[]> {
  const places = OBSERVATIONS.flatMap(({ level }, o) =>
    account.observations[o]!.found &&
    o < openObservations(account) &&
    level <= account.level
      ? [o]
      : []
  );
  const room = lensesPerObservation(account.level);
  const go = function* (placed: PlacedLens[]): Generator<PlacedLens[]> {
    const lens = account.lenses[placed.length];
    if (!lens) {
      yield placed;
      return;
    }
    yield* go([...placed, { ...lens, observation: null }]);
    for (const observation of places) {
      if (
        placed.filter((other) => other.observation === observation).length <
        room
      ) {
        yield* go([...placed, { ...lens, observation }]);
      }
    }
  };
  yield* go([]);
};

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);

describe("the Lens plan of a small account", () => {
  // One test per seed: together they went past the gate's limit on a busy
  // machine (ADR 0043).
  it.each(SEEDS)(
    "is the best of every layout there is, by both rules (seed %d)",
    (seed) => {
      const account = smallAccount(seed);
      const earned = earner(account, MULTIPLIER);
      const { invest, once } = plansOf(account);
      let [bestScore, bestRate, bestLater] = [0, 0, 0];
      for (const lenses of everyLayout(account)) {
        const { today, score } = earned(lenses);
        bestScore = Math.max(bestScore, score);
        if (today > bestRate * (1 + 1e-9)) {
          [bestRate, bestLater] = [today, score];
        } else if (today >= bestRate * (1 - 1e-9)) {
          bestLater = Math.max(bestLater, score);
        }
      }
      const now = earned(account.lenses);
      const expected =
        bestScore >= now.score * (1 + LEAST_GAIN) ? bestScore : now.score;
      expect(earned(invest.lenses).score / expected).toBeCloseTo(1, 6);
      expect(invest.proven).toBe(true);
      if (once.moves > 0) {
        const { today, score } = earned(once.lenses);
        expect(today / bestRate).toBeCloseTo(1, 5);
        expect(score / bestLater).toBeCloseTo(1, 5);
      } else {
        expect(now.today * (1 + LEAST_GAIN)).toBeGreaterThan(bestRate);
      }
    }
  );

  it("moves a Lens for today's rate on more than half of the seeds", () => {
    const moved = SEEDS.filter(
      (seed) => plansOf(smallAccount(seed)).once.moves > 0
    );
    expect(moved.length).toBeGreaterThan(SEEDS.length / 2);
  });
});

/** Level 100 with every Observation found, and more Lenses than the known
 *  account. */
const LARGE: ResearchAccount = {
  ...KNOWN,
  level: 100,
  observations: KNOWN.observations.map((observation, o) => ({
    ...observation,
    found: o < OBSERVATIONS.length,
  })),
  lenses: [
    ...KNOWN.lenses,
    { kind: "magnifyingGlass", observation: null },
    { kind: "kaleidoscope", observation: null },
  ],
};

describe("every Lens plan", () => {
  const accounts = [KNOWN, LARGE, ...SEEDS.map(smallAccount)];

  it("uses only found, open Observations with room, and every Lens once", () => {
    for (const account of accounts) {
      const { invest, once } = plansOf(account);
      for (const plan of [invest, once]) {
        for (const { observation } of plan.lenses) {
          if (observation === null) {
            continue;
          }
          expect(account.observations[observation]!.found).toBe(true);
          expect(observation).toBeLessThan(openObservations(account));
          expect(OBSERVATIONS[observation]!.level).toBeLessThanOrEqual(
            account.level
          );
          expect(
            plan.lenses.filter((lens) => lens.observation === observation)
              .length
          ).toBeLessThanOrEqual(lensesPerObservation(account.level));
        }
        const kinds = (lenses: readonly PlacedLens[]) =>
          lenses.map(({ kind }) => kind).sort();
        expect(kinds(plan.lenses)).toEqual(kinds(account.lenses));
        expect(plan.moves).toBe(lensMoves(account.lenses, plan.lenses));
      }
    }
  });

  it("is never worse than the present layout, and `once` never earns less today", () => {
    for (const account of accounts) {
      const { invest, once } = plansOf(account);
      const score = scorer(account, MULTIPLIER);
      const now = score(account.lenses) * (1 - 1e-9);
      expect(score(invest.lenses)).toBeGreaterThanOrEqual(now);
      expect(rate({ ...account, lenses: once.lenses })).toBeGreaterThanOrEqual(
        rate(account) * (1 - 1e-9)
      );
    }
  });

  it("holds nothing more to do once it is carried out", () => {
    for (const account of accounts) {
      const { invest } = plansOf(account);
      expect(plansOf({ ...account, lenses: invest.lenses }).invest.moves).toBe(
        0
      );
    }
  });
});

describe("what Insight is worth", () => {
  // One Monocle or two of them: below level 40 only one fits.
  it("does not count on two Monocles where one fits", () => {
    const [glass, one, two] = [
      "magnifyingGlass",
      "opticalMonocle",
      "opticalMonocle",
    ].map((kind) => ({ kind, observation: null }) as PlacedLens) as [
      PlacedLens,
      PlacedLens,
      PlacedLens,
    ];
    const worth = (level: number, lenses: PlacedLens[]) =>
      insightWorth({
        account: { ...smallAccount(1), level, lenses },
        multiplier: MULTIPLIER,
      }).worth;
    expect(worth(39, [glass, one, two])).toEqual(worth(39, [glass, one]));
    expect(worth(40, [glass, one, two])).not.toEqual(worth(40, [glass, one]));
  });
});

describe("the Lens plan of the known account", () => {
  const { invest, once, missing } = plansOf(KNOWN);

  it("invests: less Research EXP today, Monocles where Insight pays", () => {
    // Observation 25 has no Lens today: only with the Glasses placed again is
    // its Insight worth a Monocle.
    expect(placesOf(invest, "opticalMonocle")).toEqual([1, 1, 25, 25]);
    expect(invest.atOnce).toBeLessThan(-0.3);
    expect(invest.proven).toBe(true);
    expect(missing).toEqual([]);
  });

  it("moves only the four Monocles when pressed once, and earns the same today", () => {
    expect(once.moves).toBe(4);
    expect(once.atOnce).toBeCloseTo(0, 9);
    for (const kind of ["magnifyingGlass", "kaleidoscope"] as const) {
      expect(placesOf(once, kind)).toEqual(placesOf(KNOWN, kind));
    }
  });

  it("is not moved for a gain under 0.1%", () => {
    const glasses = (...on: number[]): PlacedLens[] =>
      on.map((observation) => ({ kind: "magnifyingGlass", observation }));
    const at = (lead: number) => {
      // One Glass on Observation 1, and 2 is better by `lead`.
      const bare: ResearchAccount = {
        ...KNOWN,
        level: 5,
        squares: KNOWN.squares.map(() => ({ level: 0, shape: null })),
        observations: KNOWN.observations.map((_, o) => ({
          found: o < 3,
          insightLevel: 0,
          insightExp: 0,
        })),
        lenses: glasses(1),
      };
      // 93 at one level gives 4% (4.24% with the all-grid bonus) an Insight
      // level, so the Insight on 1 closes the distance to 2.
      const value = (o: number, insightLevel: number) =>
        lensSum({
          ...bare,
          squares: bare.squares.map((s, i) =>
            i === 93 ? { ...s, level: 1 } : s
          ),
          observations: bare.observations.map((x, i) =>
            i === o ? { ...x, insightLevel } : x
          ),
          lenses: glasses(o),
        }).value;
      const insightLevel =
        (value(2, 0) / (1 + lead) / value(1, 0) - 1) /
        (value(1, 1) / value(1, 0) - 1);
      return plansOf({
        ...bare,
        squares: bare.squares.map((s, i) =>
          i === 93 ? { ...s, level: 1 } : s
        ),
        observations: bare.observations.map((x, i) =>
          i === 1 ? { ...x, insightLevel } : x
        ),
      });
    };
    expect(at(0.0009).invest.moves).toBe(0);
    expect(at(0.0011).invest.moves).toBe(1);
    expect(at(0.0009).once.moves).toBe(0);
    expect(at(0.0011).once.moves).toBe(1);
  });

  it("says so when the search stopped before every layout was ruled out", () => {
    const stopped = plansOf(LARGE, 2);
    expect(stopped.invest.proven).toBe(false);
    expect(plansOf(LARGE).invest.proven).toBe(true);
    const score = scorer(LARGE, MULTIPLIER);
    expect(score(stopped.invest.lenses)).toBeGreaterThanOrEqual(
      score(LARGE.lenses)
    );
  });
});

describe("a Lens plan with little to go by", () => {
  it("places the first Lens on the first Observation", () => {
    const first: ResearchAccount = {
      ...KNOWN,
      level: 1,
      squares: KNOWN.squares.map(() => ({ level: 0, shape: null })),
      observations: KNOWN.observations.map((_, o) => ({
        found: o === 0,
        insightLevel: 0,
        insightExp: 0,
      })),
      lenses: [{ kind: "magnifyingGlass", observation: null }],
    };
    const { invest } = plansOf(first);
    expect(invest.lenses).toEqual([
      { kind: "magnifyingGlass", observation: 0 },
    ]);
    expect(invest.atOnce).toBeNull();
  });

  it("moves nothing at Research level 0 or before a find", () => {
    for (const account of [
      { ...KNOWN, level: 0 },
      {
        ...KNOWN,
        observations: KNOWN.observations.map((o) => ({ ...o, found: false })),
      },
    ]) {
      const { invest, once } = plansOf(account);
      expect([invest.moves, once.moves]).toEqual([0, 0]);
    }
  });

  it("leaves a Lens of an unknown kind and its place alone", () => {
    const lenses = KNOWN.lenses.map(({ kind, observation }, i) => ({
      kind: i === 0 ? null : kind,
      observation: i === 0 ? 16 : observation,
    }));
    const { invest } = plansOf({ ...KNOWN, lenses });
    const on16 = invest.lenses.filter(({ observation }) => observation === 16);
    expect(on16.some(({ kind }) => kind === null)).toBe(true);
    expect(on16.length).toBeLessThanOrEqual(2);
  });

  it("names what it counted as 0", () => {
    const bonuses = { ...KNOWN.bonuses, jelly7: null, emporium46: null };
    const input = { account: { ...KNOWN, bonuses }, multiplier: MULTIPLIER };
    const plans = planLenses(input);
    // Today's gain rests on what a Kaleidoscope adds, not on the Insight rate.
    expect(plans.missing).toEqual(["emporium46"]);
    expect(forecastLenses(input, plans).missing.sort()).toEqual([
      "emporium46",
      "jelly7",
    ]);
  });

  it("takes a measured multiplier for the rate until the Additive part is known", () => {
    const measured = SCREEN_RATE / lensSum(KNOWN).value;
    const assumed = assumedMultiplier(KNOWN, measured);
    expect(expPerHour(KNOWN, assumed).value).toBeCloseTo(SCREEN_RATE, 0);
    expect(assumedMultiplier(KNOWN, null)).toEqual({
      otherAdditive: 0,
      otherFactors: 1,
    });
  });
});

describe("the gain in 30 days", () => {
  it("is nothing where nothing can be earned", () => {
    const input = { account: { ...KNOWN, level: 0 }, multiplier: MULTIPLIER };
    expect(forecastLenses(input, planLenses(input))).toMatchObject({
      invest: null,
      once: null,
    });
  });
});
