import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseResearch } from "@/parsers/research";
import type { GridSquare, Observation } from "@/types/research";
import {
  canBuySquare,
  canTurnShapes,
  expPerHour,
  expToNextLevel,
  insightPerHour,
  insightToNextLevel,
  isSquareOpen,
  lensesPerObservation,
  lensSum,
  multiplierFromSaves,
  openObservations,
  owned,
  playForward,
  type PlacedLens,
  type ResearchAccount,
  type ResearchBonuses,
  type OutsideMultiplier,
  type SavedAccount,
  splitMultiplier,
  squareBonus,
} from "./rules";
import { ALL_GRID_SQUARE, EXP_SQUARES, OBSERVATIONS, SQUARES } from "./tables";

/** Every bonus the known account's rates use, 0 where it has none. */
const KNOWN_BONUSES: ResearchBonuses = {
  kingDoot: 1,
  companion55: 0,
  cloud71: 1,
  cloud72: 0,
  cloud76: 0,
  sushi53: 0,
  emporium46: 1,
  jelly7: 40,
  jelly25: 0,
  stickers: 12,
  crowns: 26,
  event37: 0,
  superbit62: 0,
  menagerie22: 0,
  button0: 40,
};

const RESEARCH = parseResearch(
  JSON.parse(
    readFileSync(
      path.resolve(import.meta.dir, "../../../docs/game-data/sample-save.json"),
      "utf8"
    )
  )
)!;

/** The account of the known Save, whose rates were read on screen. */
const KNOWN: ResearchAccount = {
  level: RESEARCH.activeCharacter!.level!,
  exp: RESEARCH.activeCharacter!.exp!,
  squares: RESEARCH.squares,
  observations: RESEARCH.observations,
  lenses: RESEARCH.lenses,
  bonuses: KNOWN_BONUSES,
};

/** `account` with some Grid squares changed. */
const withSquares = (
  account: ResearchAccount,
  changes: Record<number, Partial<GridSquare>>
): ResearchAccount => ({
  ...account,
  squares: account.squares.map((square, i) => ({ ...square, ...changes[i] })),
});

/** `account` with the Grid shape that owns each square changed. */
const withOwners = (
  account: ResearchAccount,
  owners: Record<number, number | null>
): ResearchAccount =>
  withSquares(
    account,
    Object.fromEntries(
      Object.entries(owners).map(([i, shape]) => [i, { shape }])
    )
  );

/** The rate on screen, and the Additive part two shape layouts gave (#365). */
const SCREEN_RATE = 13_305_367;
const ADDITIVE_PART = 1639.0564;
const MULTIPLIER: OutsideMultiplier = splitMultiplier(KNOWN, {
  multiplier: SCREEN_RATE / lensSum(KNOWN).value,
  additivePart: ADDITIVE_PART,
}).value;

const rate = (account: ResearchAccount): number =>
  expPerHour(account, MULTIPLIER).value;

/** A made-up account: the first `found` Observations are found. */
const account = (edit: {
  level?: number;
  exp?: number;
  found?: number;
  insight?: Record<number, Partial<Observation>>;
  levels?: Record<number, number>;
  lenses?: PlacedLens[];
  bonuses?: ResearchBonuses;
}): ResearchAccount => ({
  level: edit.level ?? 1,
  exp: edit.exp ?? 0,
  squares: Array.from({ length: 240 }, (_, i) => ({
    level: edit.levels?.[i] ?? 0,
    shape: null,
  })),
  observations: Array.from({ length: 80 }, (_, o) => ({
    found: o < (edit.found ?? 1),
    insightLevel: 0,
    insightExp: 0,
    ...edit.insight?.[o],
  })),
  lenses: edit.lenses ?? [],
  bonuses: edit.bonuses ?? {},
});

const glass = (observation: number): PlacedLens => ({
  kind: "magnifyingGlass",
  observation,
});
const monocle = (observation: number): PlacedLens => ({
  kind: "opticalMonocle",
  observation,
});
const kaleidoscope = (observation: number): PlacedLens => ({
  kind: "kaleidoscope",
  observation,
});

const PLAIN: OutsideMultiplier = { otherAdditive: 0, otherFactors: 1 };

describe("Research EXP per hour", () => {
  it("is what the screen showed for each layout seen", () => {
    const cyanAway = withOwners(KNOWN, {
      70: 1,
      89: 1,
      90: null,
      91: null,
      92: null,
      110: null,
      111: null,
      112: null,
    });
    expect(Math.round(rate(KNOWN))).toBe(13_305_367);
    expect(Math.round(rate(withOwners(KNOWN, { 70: 1 })))).toBe(13_095_199);
    expect(Math.round(rate(cyanAway))).toBe(12_721_648);
    expect(Math.round(rate(withOwners(KNOWN, { 93: null, 94: null })))).toBe(
      8_922_115
    );
  });

  it("counts a Lens only on an open Observation", () => {
    // Level 1 opens five: 0 to 4.
    const on = (o: number) =>
      lensSum(account({ found: 6, lenses: [glass(o)] })).value;
    expect(on(0)).toBe(4);
    expect(on(4)).toBeGreaterThan(0);
    expect(on(5)).toBe(0);
  });

  it("counts a Kaleidoscope for the Observations beside it", () => {
    const sum = (kaleidoscopeOn: number) =>
      lensSum(
        account({
          level: 20,
          found: 14,
          lenses: [glass(8), kaleidoscope(kaleidoscopeOn)],
        })
      ).value;
    const alone = lensSum(
      account({ level: 20, found: 14, lenses: [glass(8)] })
    ).value;
    expect(sum(0) / alone).toBeCloseTo(1.3, 10);
    expect(sum(9) / alone).toBeCloseTo(1.3, 10);
    expect(sum(16) / alone).toBeCloseTo(1.3, 10);
    // 7 is the end of the row above, not beside 8.
    expect(sum(7)).toBe(alone);
    expect(sum(8)).toBe(alone);
  });

  it("takes the Stickers out of the Additive part once the Menagerie makes them a factor", () => {
    const stickers = account({
      lenses: [glass(0)],
      bonuses: { stickers: 10 },
    });
    const own = { ...stickers, bonuses: { stickers: 10, menagerie22: 1 } };
    const others = { otherAdditive: 100, otherFactors: 1 };
    expect(expPerHour(stickers, others).value).toBeCloseTo(4 * 2.5, 10);
    expect(expPerHour(own, others).value).toBeCloseTo(4 * 2 * 1.5, 10);
  });
});

describe("the totals the game counts only when the Research screen opens", () => {
  const LEVELS = 145;
  const FINDS = 26;

  it("are taken as counted just now when nothing is known", () => {
    const counted = { insightLevels: LEVELS, finds: FINDS };
    expect(rate({ ...KNOWN, counted })).toBeCloseTo(SCREEN_RATE, 3);
  });

  it("leave new levels and finds out of squares 94 and 112 until then", () => {
    const late = rate({
      ...KNOWN,
      counted: { insightLevels: LEVELS - 1, finds: FINDS - 1 },
    });
    // Square 94 gives 4 x 1.5 x 1.06 a level, square 112 5 x 1.2 x 1.06 a find.
    expect(late / SCREEN_RATE).toBeCloseTo(
      1 - (6.36 + 6.36) / (100 + ADDITIVE_PART),
      8
    );
  });

  it("stay as they are while an account is played forward", () => {
    const counted = { insightLevels: LEVELS, finds: FINDS };
    const shut = playForward({ ...KNOWN, counted }, MULTIPLIER, 720).value;
    const open = playForward(KNOWN, MULTIPLIER, 720).value;
    expect(shut.account.counted).toEqual(counted);
    expect(shut.earned).toBeLessThan(open.earned);
    expect(shut.earned).toBeGreaterThan(SCREEN_RATE * 720 * 0.999);
  });
});

describe("Insight", () => {
  it("rises per hour as the game's own Saves show", () => {
    const { value, missing } = insightPerHour(KNOWN);
    expect(value[6]).toBeCloseTo(58.248472, 6);
    expect(value[10]).toBeCloseTo(19.129219, 6);
    expect(value[22]).toBe(0);
    expect(missing).toEqual([]);
  });

  it("costs more on later Observations and higher levels", () => {
    expect(insightToNextLevel(0, 0)).toBe(2);
    expect(insightToNextLevel(0, 2)).toBeCloseTo(2 * 1.75 ** 2 + 2, 10);
    expect(insightToNextLevel(10, 1)).toBeCloseTo(9 * 1.8 * 2 + 1, 10);
  });
});

describe("Research EXP to the next level", () => {
  it("is what the Save says at levels 60 and 68", () => {
    // #363 also found it exact at 67, but no Save kept here has that number.
    const seen = RESEARCH.characters.filter(({ level }) => level! >= 60);
    expect(new Set(seen.map(({ level }) => level))).toEqual(new Set([60, 68]));
    for (const { level, expNeeded } of seen) {
      expect(expToNextLevel(level!) / expNeeded!).toBeCloseTo(1, 12);
    }
  });
});

describe("a Grid square's bonus", () => {
  it("follows its level, its Grid shape and the all-grid percent", () => {
    // Square 110: 50 a level, the cyan shape's 20%, King Doot and a cloud.
    expect(squareBonus(KNOWN, 110)).toEqual({
      value: 50 * 2 * 1.2 * 1.06,
      missing: [],
    });
    expect(
      squareBonus(withOwners(KNOWN, { 110: null }), 110).value
    ).toBeCloseTo(106, 10);
    expect(squareBonus(KNOWN, 188).value).toBe(0);
    expect(squareBonus(KNOWN, 0).value).toBe(0);
  });

  it("moves Research EXP or Insight for the EXP squares alone", () => {
    const earns = (of: ResearchAccount) =>
      JSON.stringify([
        rate(of).toPrecision(12),
        insightPerHour(of).value.map((value) => value.toPrecision(12)),
      ]);
    const now = earns(KNOWN);
    const moving = [...SQUARES.keys()].filter((i) => {
      const level = KNOWN.squares[i]!.level === 0 ? 1 : 0;
      return earns(withSquares(KNOWN, { [i]: { level } })) !== now;
    });
    expect(EXP_SQUARES).toContain(68);
    expect(EXP_SQUARES).toContain(125);
    expect(moving).toEqual(
      [...EXP_SQUARES, ALL_GRID_SQUARE].sort((a, b) => a - b)
    );
  });

  it("rises on every EXP square with square 173 and King Doot", () => {
    const without = withSquares(KNOWN, { [ALL_GRID_SQUARE]: { level: 0 } });
    const noDoot = {
      ...KNOWN,
      bonuses: { ...KNOWN_BONUSES, kingDoot: 0 },
    };
    for (const index of EXP_SQUARES) {
      const bonus = squareBonus(KNOWN, index).value;
      expect(bonus / squareBonus(without, index).value).toBeCloseTo(
        1.06 / 1.01,
        10
      );
      expect(bonus / squareBonus(noDoot, index).value).toBeCloseTo(
        1.06 / 1.01,
        10
      );
    }
  });
});

describe("a missing bonus", () => {
  it("counts as 0 and is named, only where the answer needs it", () => {
    const poor = {
      ...KNOWN,
      bonuses: { ...KNOWN_BONUSES, button0: null, jelly7: null, crowns: null },
    };
    const asZero = {
      ...KNOWN,
      bonuses: { ...KNOWN_BONUSES, button0: 0, jelly7: 0, crowns: 0 },
    };
    const poorRate = expPerHour(poor, MULTIPLIER);
    expect(poorRate.value).toBe(rate(asZero));
    expect(poorRate.missing.sort()).toEqual(["button0", "crowns"]);
    expect(insightPerHour(poor).missing).toEqual(["jelly7"]);
    expect(insightPerHour(poor).value).toEqual(insightPerHour(asZero).value);
    expect(lensSum(poor).missing).toEqual([]);
  });

  it("is not named while the square that would use it has no level", () => {
    const { missing } = expPerHour(account({ lenses: [glass(0)] }), PLAIN);
    expect(missing).toContain("button0");
    expect(missing).not.toContain("kingDoot");
    expect(missing).not.toContain("crowns");
  });
});

describe("what a level opens", () => {
  it("opens five Observations at first and all 43 at the end", () => {
    const at = (level: number) =>
      openObservations(account({ level, found: 43 }));
    expect(at(0)).toBe(0);
    expect(at(1)).toBe(5);
    expect(at(10)).toBe(10);
    expect(at(60)).toBe(29);
    expect(at(68)).toBe(29);
    expect(at(70)).toBe(34);
    expect(at(200)).toBe(OBSERVATIONS.length);
  });

  it("opens only the first Observation until it is found", () => {
    expect(openObservations(account({ level: 30, found: 0 }))).toBe(1);
  });

  it("fits a second, third and fourth Lens at 40, 70 and 120", () => {
    expect([39, 40, 69, 70, 119, 120].map(lensesPerObservation)).toEqual([
      1, 2, 2, 3, 3, 4,
    ]);
  });

  it("lets shapes turn from level 90", () => {
    expect(canTurnShapes(89)).toBe(false);
    expect(canTurnShapes(90)).toBe(true);
  });
});

describe("what the account owns", () => {
  it("starts with one Magnifying Glass and nothing to spend but its level", () => {
    const { value } = owned(account({ level: 1 }));
    expect(value).toEqual({
      lenses: { magnifyingGlass: 1, opticalMonocle: 0, kaleidoscope: 0 },
      shapes: 0,
      pointsLeft: 1,
    });
  });

  it("counts Lenses from squares 91 and 72, the level and other features", () => {
    const { lenses } = owned({
      ...KNOWN,
      bonuses: { companion153: 1, minehead2: 1, minehead12: 1, sushi8: 1 },
    }).value;
    // As the Save has them.
    const inSave = (kind: string) =>
      KNOWN.lenses.filter((lens) => lens.kind === kind).length;
    expect(lenses).toEqual({
      magnifyingGlass: inSave("magnifyingGlass"),
      opticalMonocle: inSave("opticalMonocle"),
      kaleidoscope: inSave("kaleidoscope"),
    });
  });

  it("gives Grid shapes by level, some of them only from level 20", () => {
    const shapes = (level: number, bonuses: ResearchBonuses = {}) =>
      owned(account({ level, bonuses })).value.shapes;
    expect([19, 20, 30, 50, 80, 110].map((level) => shapes(level))).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
    expect(shapes(19, { companion54: 1, event36: 1 })).toBe(1);
    expect(shapes(68, { companion54: 1, event36: 1 })).toBe(5);
  });

  it("gives points by level, more every ten levels, less what is spent", () => {
    const points = (level: number, levels = {}, bonuses = {}) =>
      owned(account({ level, levels, bonuses })).value.pointsLeft;
    expect(points(59)).toBe(59 + 5);
    expect(points(60)).toBe(60 + 6 * 2);
    expect(points(60, { 50: 1, 110: 2 })).toBe(60 + 6 * 3 - 3);
    expect(points(9, {}, { companion153: 1, sailing37: 12 })).toBe(9 + 10 + 10);
  });

  it("names every bonus it could not read", () => {
    const { missing } = owned(account({ bonuses: { event33: 0 } }));
    expect(missing).toContain("minehead2");
    expect(missing).toContain("mastery4");
    expect(missing).not.toContain("event33");
    expect(missing).not.toContain("button0");
  });
});

describe("buying a Grid square", () => {
  const can = { pointsLeft: 1, lensPlaced: true };
  const grid = (levels: Record<number, number>) => account({ levels }).squares;

  it("starts at the four middle squares", () => {
    const empty = grid({});
    const buyable = empty
      .map((_, i) => i)
      .filter((i) => canBuySquare(empty, i, can));
    expect(buyable).toEqual([109, 110, 129, 130]);
  });

  it("opens the squares left, right, above and below a bought one", () => {
    const squares = grid({ 110: 1 });
    for (const index of [90, 109, 111, 130]) {
      expect(isSquareOpen(squares, index)).toBe(true);
    }
    // Diagonal, two away, and a square the game has nothing on.
    expect(isSquareOpen(squares, 91)).toBe(false);
    expect(isSquareOpen(squares, 112)).toBe(false);
    expect(isSquareOpen(grid({ 112: 1 }), 113)).toBe(false);
  });

  it("stops at the square's highest level", () => {
    expect(canBuySquare(grid({ 110: 1 }), 110, can)).toBe(true);
    expect(canBuySquare(grid({ 110: 2 }), 110, can)).toBe(false);
  });

  it("needs a point, and a first Lens on an Observation", () => {
    const empty = grid({});
    expect(canBuySquare(empty, 110, { ...can, pointsLeft: 0 })).toBe(false);
    expect(canBuySquare(empty, 110, { ...can, lensPlaced: false })).toBe(false);
  });
});

describe("the Research multiplier from two Saves", () => {
  const first: SavedAccount = { character: 2, account: KNOWN, clock: 1000 };
  /** The Save `seconds` paid seconds later, the clock that ran beside them. */
  const later = (
    seconds: number,
    edit: Partial<ResearchAccount> = {},
    from: SavedAccount = first
  ): SavedAccount => {
    const insight = insightPerHour(from.account).value;
    return {
      ...from,
      account: {
        ...from.account,
        exp: from.account.exp + (SCREEN_RATE * seconds) / 3600,
        observations: from.account.observations.map((observation, o) => ({
          ...observation,
          insightExp:
            observation.insightExp + ((insight[o] ?? 0) * seconds) / 3600,
        })),
        ...edit,
      },
      clock: from.clock! + seconds,
    };
  };

  it("is the EXP gained over the time the Insight says was paid", () => {
    // A clock that ran on without paying does not count.
    const second = { ...later(150), clock: 2000 };
    const measured = multiplierFromSaves(first, second);
    expect(measured).toMatchObject({ ok: true, missing: [] });
    if (measured.ok) {
      expect(measured.paidSeconds).toBeCloseTo(150, 6);
      expect(measured.multiplier).toBeCloseTo(779.668, 3);
    }
  });

  it("takes the game's clock when no Optical Monocle earns", () => {
    const from = {
      ...first,
      account: {
        ...KNOWN,
        lenses: KNOWN.lenses.filter((lens) => lens.kind !== "opticalMonocle"),
      },
    };
    const measured = multiplierFromSaves(from, later(150, {}, from));
    expect(measured).toMatchObject({ ok: true, paidSeconds: 150 });
    expect(
      multiplierFromSaves({ ...from, clock: null }, later(150, {}, from))
    ).toEqual({ ok: false, refused: "noTimePassed" });
  });

  it("takes the clock when a bonus of the Insight rate is missing", () => {
    // Jelly 7 as 0 would make the paid time 1.4 times too long.
    const bonuses = { ...KNOWN_BONUSES, jelly7: null };
    const measured = multiplierFromSaves(
      { ...first, account: { ...KNOWN, bonuses } },
      later(150, { bonuses })
    );
    expect(measured).toMatchObject({ ok: true, paidSeconds: 150 });
  });

  it("does not mind Lenses of one kind that changed slots", () => {
    const lenses = KNOWN.lenses.toReversed();
    expect(multiplierFromSaves(first, later(150, { lenses })).ok).toBe(true);
  });

  it("is refused when the character, a level or the layout differs", () => {
    const refused = (second: SavedAccount) => {
      const answer = multiplierFromSaves(first, second);
      return answer.ok ? null : answer.refused;
    };
    const observations = (edit: Partial<Observation>) =>
      KNOWN.observations.map((observation, o) =>
        o === 6 ? { ...observation, ...edit } : observation
      );
    expect(refused({ ...later(150), character: 3 })).toBe("character");
    expect(refused(later(150, { level: 69 }))).toBe("level");
    expect(refused(later(150, withOwners(KNOWN, { 70: 1 })))).toBe("squares");
    expect(refused(later(150, withSquares(KNOWN, { 129: { level: 2 } })))).toBe(
      "squares"
    );
    expect(
      refused(later(150, { observations: observations({ insightLevel: 17 }) }))
    ).toBe("observations");
    expect(refused(later(150, { lenses: KNOWN.lenses.slice(1) }))).toBe(
      "lenses"
    );
    expect(
      refused(later(150, { counted: { insightLevels: 145, finds: 26 } }))
    ).toBe("counted");
    expect(
      refused(later(150, { bonuses: { ...KNOWN_BONUSES, crowns: 27 } }))
    ).toBe("bonuses");
  });

  it("is refused for the same Save twice and for an older one", () => {
    const refused = { ok: false, refused: "noTimePassed" } as const;
    expect(multiplierFromSaves(first, first)).toEqual(refused);
    expect(multiplierFromSaves(later(150), first)).toEqual(refused);
  });

  it("is refused when no Magnifying Glass earns", () => {
    const idle = { ...first, account: { ...KNOWN, lenses: [monocle(6)] } };
    expect(multiplierFromSaves(idle, later(150, {}, idle))).toEqual({
      ok: false,
      refused: "nothingEarned",
    });
  });
});

describe("an account some hours on", () => {
  it("has earned its rate, and Insight, while no level is reached", () => {
    const { value, missing } = playForward(KNOWN, MULTIPLIER, 1);
    expect(value.earned).toBeCloseTo(SCREEN_RATE, 0);
    expect(value.account.exp).toBeCloseTo(KNOWN.exp + SCREEN_RATE, 0);
    expect(
      value.account.observations[6]!.insightExp -
        KNOWN.observations[6]!.insightExp
    ).toBeCloseTo(58.248472, 6);
    expect(missing).toEqual([]);
  });

  it("is the same after no time, and the given one is left as it was", () => {
    const before = structuredClone(KNOWN);
    expect(playForward(KNOWN, MULTIPLIER, 0).value).toEqual({
      account: KNOWN,
      earned: 0,
    });
    playForward(KNOWN, MULTIPLIER, 100);
    expect(KNOWN).toEqual(before);
  });

  it("ends where a payout every ten seconds ends", () => {
    const start = account({
      level: 8,
      exp: 100,
      found: 5,
      levels: { 93: 3, 94: 4 },
      lenses: [glass(4), glass(3), monocle(4), monocle(0)],
    });
    const hours = 24;
    const payouts = 360;
    // The game's own way, which pays each second: pay, then raise what is due.
    const each = structuredClone(start) as {
      -readonly [K in keyof ResearchAccount]: ResearchAccount[K];
    };
    let earned = 0;
    for (let i = 0; i < hours * payouts; i++) {
      const exp = expPerHour(each, PLAIN).value / payouts;
      const insight = insightPerHour(each).value;
      earned += exp;
      each.exp += exp;
      each.observations.forEach((observation, o) => {
        observation.insightExp += (insight[o] ?? 0) / payouts;
        const cost = insightToNextLevel(o, observation.insightLevel);
        if (observation.insightExp >= cost) {
          observation.insightExp -= cost;
          observation.insightLevel++;
        }
      });
      if (each.exp >= expToNextLevel(each.level)) {
        each.exp -= expToNextLevel(each.level);
        each.level++;
      }
    }
    const { value } = playForward(start, PLAIN, hours);
    expect(value.account.level).toBe(each.level);
    expect(each.level).toBeGreaterThan(start.level);
    expect(value.account.observations.map((o) => o.insightLevel)).toEqual(
      each.observations.map((o) => o.insightLevel)
    );
    expect(value.earned / earned).toBeCloseTo(1, 3);
  });

  it("raises a level whose EXP is there already", () => {
    const start = account({
      level: 1,
      exp: expToNextLevel(1) + expToNextLevel(2) + 5,
      found: 5,
      insight: { 3: { insightExp: insightToNextLevel(3, 0) + 1 } },
    });
    const { value } = playForward(start, PLAIN, 1);
    expect(value.account.level).toBe(3);
    expect(value.account.exp).toBeCloseTo(5, 6);
    expect(value.account.observations[3]).toMatchObject({ insightLevel: 1 });
    expect(value.account.observations[3]!.insightExp).toBeCloseTo(1, 6);
    expect(value.earned).toBe(0);
  });

  it("earns nothing at Research level 0", () => {
    const start = account({ level: 0, found: 1, lenses: [glass(0)] });
    expect(playForward(start, PLAIN, 24).value.earned).toBe(0);
  });
});
