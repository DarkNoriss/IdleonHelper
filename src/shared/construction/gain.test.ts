import { describe, expect, test } from "bun:test";
import { nextLevelNeed } from "./buildings";
import type { ConstructionCycleSummary } from "./cycle-summary";
import { constructionGain } from "./gain";
import { gainWords } from "./gain-words";
import type { Rates } from "./rules";
import { sampleCycle } from "./testing/cycle";

const HOUR = 3_600_000;
const START = 1_800_000_000_000;
const WEIGHTS: Rates = { flaggyRate: 4, constructionExp: 1, buildRate: 1 };
const ONE: Rates = { buildRate: 100, constructionExp: 100, flaggyRate: 100 };
const by = (build: number, exp: number, flaggy: number): Rates => ({
  buildRate: 100 * build,
  constructionExp: 100 * exp,
  flaggyRate: 100 * flaggy,
});

/** A Cycle that ends `hours` after the first one. */
const at = (
  hours: number,
  after: Rates | null = ONE,
  edit: Partial<ConstructionCycleSummary> = {}
): ConstructionCycleSummary =>
  sampleCycle(START + hours * HOUR, {
    end: START + hours * HOUR,
    weights: WEIGHTS,
    rates: { before: ONE, after, planned: ONE, untouched: ONE },
    ...edit,
  });
/** One each 4 hours, for so many days. */
const days = (
  n: number,
  after: Rates,
  edit: (cycle: number) => Partial<ConstructionCycleSummary> = () => ({})
) => Array.from({ length: n * 6 + 1 }, (_, i) => at(4 * i, after, edit(i)));
const verdictsOf = (cycles: readonly ConstructionCycleSummary[]) =>
  Object.fromEntries(
    constructionGain(cycles)!.verdicts.map(({ of, result, why }) => [
      of,
      [result, ...why.map(({ kind }) => kind)],
    ])
  );
const PAYS = {
  paid: [{ building: 0, level: 2, salt: 1, price: 1 }],
};

describe("the rates against the Untouched board", () => {
  test("weighted by the time between the Cycles", () => {
    // Twice the build rate for 1 hour, then four times for 3.
    const { measured } = constructionGain([
      at(4),
      at(0, by(2, 1, 1)),
      at(1, by(4, 1, 1)),
    ])!;
    expect(measured.hours).toBe(4);
    expect(measured.gain!.times.buildRate).toBeCloseTo((2 + 3 * 4) / 4);
    expect(measured.gain!.times.flaggyRate).toBe(1);
    // A sixth of the weights: 2^(1/4) x 4^(3/4), to the power of 1/6.
    expect(measured.gain!.together).toBeCloseTo(
      (2 ** 0.25 * 4 ** 0.75) ** (1 / 6) - 1
    );
  });

  test("a level gained helps both sides", () => {
    const grown = at(4, by(3, 1, 1));
    const { measured } = constructionGain([
      at(0, by(2, 1, 1)),
      {
        ...grown,
        rates: { ...grown.rates!, untouched: by(1.5, 1, 1) },
      },
      at(8),
    ])!;
    expect(measured.gain!.times.buildRate).toBeCloseTo(2);
  });

  test("a time without rates is left out and named", () => {
    const gain = constructionGain([
      at(0, by(2, 1, 1)),
      at(4, null, { rates: null }),
      at(8, null, { rates: null }),
      at(12),
    ])!;
    // The Cycle after says what the board gave before it.
    expect(gain.measured).toMatchObject({ hours: 12, unknownHours: 4 });
    expect(gainWords(gain).join("\n")).toContain("4.0 hours are left out");
  });

  test("fewer than two Cycles say nothing", () => {
    expect(constructionGain([])).toBeNull();
    expect(constructionGain([at(0)])).toBeNull();
  });
});

describe("progress against rate times time", () => {
  const PRICE = 1000;
  /** A Flag that has been standing, and a Building in its Build slot. */
  const fills = (
    hours: number,
    filled: number,
    progress: number,
    { flag = 10, building = 7, level = 200 } = {}
  ): ConstructionCycleSummary => {
    const flagIs = { slot: 3, perHour: flag };
    const buildingIs = { building: 9, level, perHour: building };
    return at(hours, ONE, {
      flags: [{ ...flagIs, filled, price: PRICE }],
      saved: {
        gameClock: 5000 + hours * 3600,
        buildings: [{ ...buildingIs, progress }],
      },
      leaves: { flags: [flagIs], buildings: [buildingIs] },
    });
  };
  const checkOf = (cycles: readonly ConstructionCycleSummary[]) =>
    constructionGain(cycles)!.check;

  test("agrees within 1%", () => {
    const check = checkOf([fills(0, 5, 0), fills(4, 45.1, 28)]);
    expect(check).toMatchObject({ compared: 2, leftOut: 0, wrong: [] });
    expect(check.off.flags).toBeCloseTo(0.0025);
    expect(check.off.buildings).toBeCloseTo(0);
  });

  test("further off, it says what", () => {
    const gain = constructionGain([fills(0, 5, 0), fills(4, 45, 20)])!;
    expect(gain.check.wrong).toMatchObject([
      { what: { kind: "building", building: 9 } },
    ]);
    expect(gainWords(gain).join("\n")).toContain(
      "MORE THAN 1% OFF: Pulse Mage, -28.6%"
    );
  });

  test("a rate or level that changed between is left out", () => {
    expect(
      checkOf([fills(0, 5, 0), fills(4, 99, 28, { flag: 20 })])
    ).toMatchObject({ compared: 1, leftOut: 1, wrong: [] });
    expect(
      checkOf([fills(0, 5, 0), fills(4, 45, 3, { level: 201 })])
    ).toMatchObject({ compared: 1, leftOut: 1, wrong: [] });
  });

  test("the same Save twice is no comparison", () => {
    const again = { ...fills(4, 5, 0), saved: fills(0, 5, 0).saved };
    expect(checkOf([fills(0, 5, 0), again])).toMatchObject({
      compared: 0,
      leftOut: 0,
      off: { flags: null, buildings: null },
    });
  });

  test("a full one is left out, and what it lost is named once", () => {
    const need = nextLevelNeed(9, 200);
    const gain = constructionGain([
      fills(0, 5, 0),
      fills(4, PRICE + 10, need + 7),
      fills(8, PRICE + 50, need + 35),
    ])!;
    expect(gain.check).toMatchObject({ compared: 0, wrong: [] });
    expect(gain.check.full).toHaveLength(2);
    const said = gainWords(gain).join("\n");
    expect(said).toContain("it was full: the Cog slot at row 1, column 4, 5.0");
    expect(said).toMatch(/it was full: Pulse Mage, \d/);
  });
});

test("a Hunt round is no Construction Cycle, but its Cogs count", () => {
  const hunt = { round: 1, withoutGain: 0, closing: null };
  const collected = { jewel: 1, byMaker: [0, 0, 0, 40], unknown: 0 };
  const { counts } = constructionGain([
    sampleCycle(0),
    sampleCycle(3_600_000, { hunt, collected, ended: "failed" }),
    sampleCycle(7_200_000),
  ])!;
  expect(counts).toMatchObject({ cycles: 2, notDone: 0, jewelCogs: 1 });
  expect(counts.byMaker[3]).toBe(40);
});

describe("the verdicts", () => {
  test("too early", () => {
    expect(verdictsOf(days(3, by(2, 1, 2)))).toEqual({
      "7 days": ["not proven", "tooEarly"],
      "1,000 Ulti Cogs": ["not proven", "tooEarly"],
      "30 days": ["not proven", "tooEarly"],
    });
  });

  test("7 days: the three rates together, so a lower EXP is no failure", () => {
    expect(verdictsOf(days(7, by(1.5, 0.98, 1.5)))["7 days"]).toEqual([
      "passed",
      "above",
    ]);
    expect(verdictsOf(days(7, by(1, 0.9, 1)))["7 days"]).toEqual([
      "failed",
      "notAbove",
    ]);
    // What comes after the 7 days does not change it.
    expect(
      verdictsOf([...days(7, by(1, 0.9, 1)), at(172, by(9, 9, 9)), at(300)])[
        "7 days"
      ]
    ).toEqual(["failed", "notAbove"]);
  });

  test("1,000 Ulti Cogs: a Flaggy rate below x2 is a question, no failure", () => {
    const ultis = (flaggy: number) =>
      verdictsOf(
        days(4, by(1, 1, flaggy), () => ({
          collected: { jewel: 0, byMaker: [0, 0, 0, 50], unknown: 0 },
        }))
      )["1,000 Ulti Cogs"];
    expect(ultis(2.5)).toEqual(["passed", "flaggy"]);
    expect(ultis(1.5)).toEqual(["not proven", "askAboutHunt"]);
  });

  describe("1,000 Ulti Cogs, with a board laid for a low Flaggy rate", () => {
    const LOW: Rates = { flaggyRate: 0.05, constructionExp: 1, buildRate: 4 };
    const ultis = (
      edit: (cycle: number) => Partial<ConstructionCycleSummary>
    ) => {
      const gain = constructionGain(
        days(4, by(1.6, 1, 0.3), (i) => ({
          weights: LOW,
          collected: { jewel: 0, byMaker: [0, 0, 0, 50], unknown: 0 },
          ...edit(i),
        }))
      )!;
      return {
        verdict: gain.verdicts.find(({ of }) => of === "1,000 Ulti Cogs")!,
        said: gainWords(gain).join("\n"),
      };
    };
    const measured = (times: number) => ({
      measured: {
        next: { slot: 115, days: 400 },
        flaggyRate: ONE.flaggyRate * times,
      },
    });

    test("the hunt is judged by the board that Auto measured", () => {
      const good = ultis(() => measured(2.5));
      expect(good.verdict).toMatchObject({
        result: "passed",
        why: [{ kind: "flaggy", times: 2.5, of: "measured" }],
      });
      expect(good.said).toContain(
        "(Flaggy rate 1, EXP 1, build rate 4), the Cog board would give a Flaggy rate x2.50"
      );
      expect(ultis(() => measured(1.5)).verdict).toMatchObject({
        result: "not proven",
        why: [{ kind: "askAboutHunt", times: 1.5, of: "measured" }],
      });
    });

    test("without the measure it is not judged, and the tool says why", () => {
      const { verdict, said } = ultis(() => ({}));
      expect(verdict).toMatchObject({
        result: "not proven",
        why: [{ kind: "flaggyNotMeasured" }],
      });
      expect(said).toContain("The hunt is not judged");
      // Nor when no summary says any weights.
      expect(ultis(() => ({ weights: null })).verdict.why).toEqual([
        { kind: "flaggyNotMeasured" },
      ]);
      // A Cycle without a plan left the board of the one before.
      expect(
        ultis((i) => (i < 5 ? {} : { weights: null })).verdict.why
      ).toEqual([{ kind: "flaggyNotMeasured" }]);
    });

    test("the first Cycle that has it judges", () => {
      expect(
        ultis((i) => (i < 22 ? {} : measured(3))).verdict.why
      ).toMatchObject([{ kind: "flaggy", times: 3 }]);
    });
  });

  test("30 days: rates and levels", () => {
    const thirty = (rates: Rates, edit = PAYS) =>
      verdictsOf(days(30, rates, (i) => (i % 3 === 0 ? edit : {})))["30 days"];
    expect(thirty(by(2, 1, 2))).toEqual(["passed", "above"]);
    expect(thirty(by(1, 0.5, 1))).toEqual(["failed", "notAbove"]);
    expect(thirty(by(2, 1, 2), { paid: [] })).toEqual([
      "failed",
      "above",
      "fewLevels",
    ]);
  });

  test("30 days: few levels say nothing when salts were short", () => {
    expect(
      verdictsOf(
        days(30, by(2, 1, 2), () => ({
          missingSalts: [{ salt: 3, needed: 9, there: 1 }],
        }))
      )["30 days"]
    ).toEqual(["passed", "above", "saltsShort"]);
  });

  test("off for more than 3 days in 30 is not proven", () => {
    const without = (from: number, to: number) =>
      verdictsOf(
        days(30, by(2, 1, 2), () => PAYS).filter(
          (_, i) => i <= from * 6 || i >= to * 6
        )
      )["30 days"];
    expect(without(10, 13)).toEqual(["passed", "above"]);
    expect(without(10, 14)).toEqual(["not proven", "wasOff"]);
  });
});
