// What Minehead Auto gained (#573), on made-up Minehead Cycles.
import { describe, expect, test } from "bun:test";
import type { MineheadCycleSummary } from "./cycle-summary";
import { type GainInput, mineheadGain, type Verdict } from "./gain";
import { gainWords } from "./gain-words";
import { buyByTheGuide } from "./guide-order";
import type { PlayedGame } from "./played-game";
import { withLevels } from "./rules";
import { UPGRADE } from "./tables";
import { DAY, HOUR, madeDays } from "./testing/gain-cycles";
import { SAMPLE, SAMPLE_BASE_DAMAGE } from "./testing/sample-account";

/** Without the Strength, which takes the time. */
const noStrength = (days: number) => ({ ...madeDays(days), untouched: null });

const gainOf = (input: GainInput) => mineheadGain(input)!;
const verdictOf = (input: GainInput, of: Verdict["of"]) => {
  const { result, why } = gainOf(input).verdicts.find((one) => one.of === of)!;
  return { result, why };
};
const eachGame = (
  cycles: MineheadCycleSummary[],
  change: (game: PlayedGame, n: number) => PlayedGame
) => {
  let n = 0;
  return cycles.map((cycle) => ({
    ...cycle,
    games: cycle.games.map((game) => change(game, n++)),
  }));
};

describe("Strength", () => {
  const input = madeDays(31);
  const gain = gainOf(input);
  if ("unknown" in gain.strength) {
    throw new Error(gain.strength.unknown);
  }
  const { now, untouched, guide } = gain.strength;

  test("good buys beat the Untouched upgrades and the guide's order", () => {
    expect(now).toBeGreaterThan(untouched);
    expect(now).toBeGreaterThan(guide!);
    expect(guide!).toBeGreaterThan(untouched);
    expect(gain.verdicts[1]).toMatchObject({
      of: "buying",
      result: "passed",
      why: [{ kind: "aboveGuide", times: now / guide! }],
    });
  });

  test("today's bonuses from outside help every side", () => {
    const without = gainOf({
      ...input,
      cycles: input.cycles.map((cycle) => ({
        ...cycle,
        games: cycle.games.map((game) => ({
          ...game,
          kit: { ...game.kit, combo: game.kit.combo - 0.05 },
        })),
      })),
    }).strength;
    if ("unknown" in without) {
      throw new Error(without.unknown);
    }
    expect(now).toBeGreaterThan(without.now);
    expect(untouched).toBeGreaterThan(without.untouched);
    expect(guide!).toBeGreaterThan(without.guide!);
  });

  test("a new base damage from outside changes all alike", () => {
    const double = gainOf({
      ...input,
      measured: { ...input.measured!, baseDamage: 2 * SAMPLE_BASE_DAMAGE },
    }).strength;
    if ("unknown" in double) {
      throw new Error(double.unknown);
    }
    expect(double.now / now).toBeCloseTo(2, 9);
    expect(double.untouched / untouched).toBeCloseTo(2, 9);
    expect(double.guide! / guide!).toBeCloseTo(2, 9);
  });

  test("bad buys fail after 30 days", () => {
    const bad = madeDays(
      31,
      Array.from({ length: 4 }, () => UPGRADE.mineyFarmey1)
    );
    expect(verdictOf(bad, "buying")).toMatchObject({
      result: "failed",
      why: [{ kind: "notAboveGuide" }],
    });
  });

  test("nothing is judged on what is not known", () => {
    const gapOf = (more: Partial<GainInput>) =>
      gainOf({ ...input, ...more }).strength;
    expect(gapOf({ untouched: null })).toEqual({ unknown: "nothingBought" });
    expect(gapOf({ measured: null })).toEqual({ unknown: "measured" });
    expect(
      gapOf({ cycles: input.cycles.map((one) => ({ ...one, games: [] })) })
    ).toEqual({ unknown: "outside" });
    const older = input.cycles.map((cycle) => ({
      ...cycle,
      after: { ...cycle.after, researchLevel: null },
    }));
    expect(verdictOf({ ...input, cycles: older }, "buying")).toEqual({
      result: "not proven",
      why: [{ kind: "strengthUnknown", gap: "guide" }],
    });
  });
});

test("the guide's order takes one level of each in turn, and only open ones", () => {
  const purse = { mineCurrency: 1e6, discount: 50 };
  const levelsAt = (researchLevel: number) =>
    buyByTheGuide(SAMPLE.account, { ...purse, researchLevel })!.upgradeLevels;
  const start = SAMPLE.account.upgradeLevels;
  // Base Damage II opens at Research level 24
  expect(levelsAt(23)[UPGRADE.baseDamage2]).toBe(start[UPGRADE.baseDamage2]!);
  expect(levelsAt(24)[UPGRADE.baseDamage2]).toBeGreaterThan(
    start[UPGRADE.baseDamage2]!
  );
  expect(levelsAt(60)[UPGRADE.bigHitCombos]).toBe(start[UPGRADE.bigHitCombos]!);
  expect(
    buyByTheGuide(withLevels(SAMPLE.account, 0, 1), {
      mineCurrency: 0,
      discount: 50,
      researchLevel: 60,
    })
  ).toEqual(withLevels(SAMPLE.account, 0, 1));
});

describe("the model", () => {
  test("is judged after 30 games", () => {
    expect(verdictOf(noStrength(9), "model")).toEqual({
      result: "not proven",
      why: [{ kind: "tooEarly", left: 3 }],
    });
  });

  test("fits as long as so little is likely enough", () => {
    // 30 games at 2%: no win comes up more often than not
    const input = noStrength(10);
    const { fit } = gainOf(input);
    expect(fit.judged).toBe(30);
    expect(fit.expectedWins).toBeCloseTo(0.6, 9);
    expect(fit.winsLikely).toBeCloseTo(0.98 ** 30, 9);
    expect(fit.hpTaken).toBeCloseTo(18, 9);
    expect(fit.hpExpected).toBeCloseTo(18, 9);
    expect(verdictOf(input, "model")).toEqual({
      result: "passed",
      why: [{ kind: "fits" }],
    });
  });

  test("fails on too few wins, and then no gain is claimed", () => {
    const input = madeDays(31);
    const cycles = eachGame(input.cycles, (game) => ({ ...game, chance: 0.3 }));
    expect(verdictOf({ ...input, cycles }, "model")).toEqual({
      result: "failed",
      why: [{ kind: "fewWins" }],
    });
    expect(verdictOf({ ...input, cycles }, "buying")).toEqual({
      result: "not proven",
      why: [{ kind: "modelFailed" }],
    });
  });

  test("fails on too little HP taken", () => {
    const input = noStrength(10);
    const cycles = eachGame(input.cycles, (game) => ({
      ...game,
      turns: game.turns.map((turn) => ({ ...turn, hp: 60_000 })),
    }));
    expect(verdictOf({ ...input, cycles }, "model")).toEqual({
      result: "failed",
      why: [{ kind: "littleHp" }],
    });
  });

  test("more wins than expected are no gain", () => {
    const input = noStrength(10);
    const cycles = eachGame(input.cycles, (game, n) =>
      n < 15 ? { ...game, result: "won" } : game
    );
    expect(verdictOf({ ...input, cycles }, "model").result).toBe("passed");
    const words = gainWords(gainOf({ ...input, cycles }));
    expect(words.join("\n")).toContain("More wins than expected prove nothing");
    expect(gainWords(gainOf(input)).join("\n")).not.toContain("More wins");
  });

  test("a game taken over or broken off is not held against it", () => {
    const input = noStrength(10);
    const cycles = eachGame(input.cycles, (game, n) =>
      n === 0
        ? { ...game, takenOver: true, chance: null, expected: null }
        : n === 1
          ? { ...game, result: "stands" }
          : game
    );
    const { fit, games } = gainOf({ ...input, cycles });
    expect(fit.judged).toBe(28);
    expect(games).toEqual({
      started: 29,
      won: 0,
      lost: 29,
      other: 1,
      takenOver: 1,
    });
  });
});

describe("the daily tries", () => {
  /** The Cycle of that day leaves these tries. */
  const leaving = (
    days: number,
    day: number,
    more: Partial<MineheadCycleSummary>,
    triesLeft = 3
  ) => {
    const input = noStrength(days);
    input.cycles[day] = {
      ...input.cycles[day]!,
      games: [],
      ...more,
      after: { ...input.cycles[day]!.after, triesLeft },
    };
    return input;
  };

  test("none lost in 30 days passes", () => {
    expect(verdictOf(noStrength(31), "playing")).toEqual({
      result: "passed",
      why: [{ kind: "noTryLost" }],
    });
    expect(verdictOf(noStrength(30), "playing")).toMatchObject({
      result: "not proven",
      why: [{ kind: "tooEarly" }],
    });
  });

  test("those a failed Minehead Cycle left are lost at the reset", () => {
    for (const left of [3, 1]) {
      const input = leaving(31, 12, { ended: "failed" }, left);
      expect(verdictOf(input, "playing")).toEqual({
        result: "failed",
        why: [{ kind: "triesLost", tries: left }],
      });
    }
  });

  test("a later Minehead Cycle of the same day can still play them", () => {
    const input = leaving(31, 12, { ended: "failed" });
    const again = noStrength(31).cycles[12]!;
    input.cycles.push({
      ...again,
      start: again.start + HOUR,
      end: again.end + HOUR,
    });
    expect(gainOf(input).lost).toEqual([]);
  });

  test("a reset by a slow game's clock takes none that are still there", () => {
    const input = leaving(31, 12, { ended: "failed" }, 1);
    input.cycles[13] = {
      ...input.cycles[13]!,
      before: { ...input.cycles[13]!.before, triesLeft: 1 },
    };
    expect(gainOf(input).lost).toEqual([]);
  });

  test("with playing switched off or after a stop nothing is proven", () => {
    for (const ended of ["done", "stopped"] as const) {
      expect(verdictOf(leaving(31, 12, { ended }), "playing")).toEqual({
        result: "not proven",
        why: [{ kind: "notPlaying", tries: 3 }],
      });
    }
  });

  test("more than three days off in 30 are not proven", () => {
    const without = (days: number) => {
      const input = noStrength(34);
      return {
        ...input,
        cycles: input.cycles.filter((_, day) => day < 10 || day >= 10 + days),
      };
    };
    expect(gainOf(without(3)).idleDays).toHaveLength(3);
    expect(verdictOf(without(3), "playing").result).toBe("passed");
    for (const of of ["buying", "playing"] as const) {
      expect(verdictOf(without(4), of)).toEqual({
        result: "not proven",
        why: [{ kind: "wasOff", days: 4 }],
      });
    }
  });
});

test("counts Opponents beaten, in whatever order the Minehead Cycles come", () => {
  const input = noStrength(3);
  const { opponent } = input.cycles[2]!.after;
  input.cycles[2]!.after = {
    ...input.cycles[2]!.after,
    opponent: opponent! + 1,
  };
  const gain = gainOf(input);
  expect(gain.opponents).toEqual({ before: opponent, after: opponent! + 1 });
  expect(gain.to - gain.from).toBe(2 * DAY + 5 * 60_000);
  expect(gainOf({ ...input, cycles: input.cycles.toReversed() })).toEqual(gain);
  expect(mineheadGain({ ...input, cycles: [] })).toBeNull();
});
