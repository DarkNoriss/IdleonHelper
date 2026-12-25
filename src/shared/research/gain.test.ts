// What Research Auto gained (#422), on Research Cycles of a made-up game whose
// true EXP is known.
import { describe, expect, it } from "bun:test";
import { researchGain, type ResearchGain } from "./gain";
import { gainWords } from "./gain-words";
import { playForward, type ResearchAccount } from "./rules";
import { KNOWN, MULTIPLIER, withFewFound } from "./testing/known-account";
import {
  byResearchAuto,
  cycleOf,
  HOUR_MS,
  playCycles,
  START,
} from "./testing/played-cycles";

const untouchedFor = (hours: number): number =>
  playForward(KNOWN, MULTIPLIER, hours).value.earned;

const newest = ({ rows }: ResearchGain) => rows.at(-1)!;
const DAY_MS = 24 * HOUR_MS;

describe("ten days of Research Auto on a slow clock", () => {
  const { cycles, earned } = playCycles(10, {
    moves: byResearchAuto,
    realHours: 1.25,
  });
  const gain = researchGain({ cycles })!;

  it("counts what the game paid, over the hours it paid", () => {
    expect(newest(gain).point.hours).toBeCloseTo(240, 3);
    expect(newest(gain).point.earned / earned).toBeCloseTo(1, 9);
    expect(gain.counted).toEqual({
      roughly: 0,
      byClock: 0,
      guessed: 0,
      unread: 0,
    });
  });

  it("gives the Untouched layout the same hours", () => {
    const { untouched, untouchedRate, rate } = newest(gain).point;
    expect(untouched / untouchedFor(240)).toBeCloseTo(1, 6);
    expect(newest(gain).gain).toBeCloseTo(earned / untouchedFor(240) - 1, 6);
    // The rate read on screen for this layout (#365).
    expect(untouchedRate).toBeCloseTo(13_305_367, 0);
    expect(rate).toBe(cycles.at(-1)!.rateBefore!);
  });

  it("says how much of the real time was paid", () => {
    expect(gain.paidShare).toBeCloseTo(0.8, 6);
  });

  it("has a row for each mark reached, and no verdict yet", () => {
    expect(gain.rows.map(({ mark }) => mark)).toEqual([48, 168, null]);
    expect(gain.verdicts).toEqual([]);
    expect(gain.atOnce).toEqual([]);
    const words = gainWords(gain).join("\n");
    expect(words).toContain("the first comes after 336 paid hours, in 96");
    expect(words).toContain("Share of real time paid: 80%.");
  });

  it("agrees with the forecast, which plans the same days", () => {
    const { gain: real, forecastWithFinds } = newest(gain);
    // The half hours before the moves are the difference.
    expect(Math.abs(real! - forecastWithFinds!)).toBeLessThan(0.03);
  });

  it("does not care in which order the Research Cycles come", () => {
    expect(researchGain({ cycles: cycles.toReversed() })).toEqual(gain);
  });
});

it("adds what a Research level on the way cost", () => {
  // Level 68 to 70, by hand: the EXP on the Save drops, the total rises.
  const at69 = { ...KNOWN, level: 69, exp: 1000 };
  const gain = researchGain({
    cycles: [
      cycleOf({ ...KNOWN, exp: 0 }, START),
      cycleOf(at69, START + DAY_MS),
    ],
  })!;
  // 670 + 10 (1 + 68^3.72 / 10) 1.1^68 1.01^48
  const cost = 670 + 10 * (1 + 68 ** 3.72 / 10) * 1.1 ** 68 * 1.01 ** 48;
  expect(newest(gain).point.earned / (cost + 1000)).toBeCloseTo(1, 9);
});

it("lets a new bonus from elsewhere help both sides from when it came", () => {
  const better = {
    ...MULTIPLIER,
    otherFactors: MULTIPLIER.otherFactors * 1.35,
  };
  const { cycles } = playCycles(2, {
    outsideAt: (hour) => (hour < 36 ? MULTIPLIER : better),
  });
  const { gain, point } = newest(researchGain({ cycles })!);
  expect(gain).toBeCloseTo(0, 6);
  expect(point.untouched).toBeGreaterThan(untouchedFor(48) * 1.05);
});

it("finds a new bonus when no Research Cycle read the rate meanwhile", () => {
  const better = {
    ...MULTIPLIER,
    otherFactors: MULTIPLIER.otherFactors * 1.35,
  };
  const { cycles } = playCycles(8, {
    outsideAt: (hour) => (hour < 60 ? MULTIPLIER : better),
  });
  for (const cycle of cycles.slice(1, 7)) {
    cycle.rateBefore = cycle.rateAfter = null;
    cycle.outside = MULTIPLIER;
  }
  const { gain, point } = newest(researchGain({ cycles })!);
  expect(gain).toBeCloseTo(0, 5);
  expect(point.rate / point.untouchedRate).toBeCloseTo(1, 9);
});

it.each(["cloud71", "emporium46", "stickers"] as const)(
  "gives the Untouched layout a new %s too",
  (bonus) => {
    const { cycles } = playCycles(4, {
      bonusesOn: (day) =>
        day < 2 ? {} : { [bonus]: KNOWN.bonuses[bonus]! + 5 },
    });
    const { gain, point } = newest(researchGain({ cycles })!);
    // Only an Insight rate tells the half hour in which it came.
    expect(gain).toBeCloseTo(0, 3);
    expect(point.rate / point.untouchedRate).toBeCloseTo(1, 9);
  }
);

describe("from an earlier Save", () => {
  const { cycles, earned } = playCycles(4, { moves: byResearchAuto });
  const [first, ...rest] = cycles;
  const saves = [{ saved: first!.saved, shapes: [] }];
  const gain = researchGain({ cycles: rest, saves, kept: { days: [] } })!;

  it("starts there, with the layout it has", () => {
    expect(gain.fromEarlier).toBe(true);
    expect(gain.startedAt).toBe(START);
    expect(newest(gain).point.hours).toBeCloseTo(96, 3);
    expect(newest(gain).point.earned / earned).toBeCloseTo(1, 9);
    expect(newest(gain).point.untouched / untouchedFor(96)).toBeCloseTo(1, 4);
  });

  it("shows when the game paid less than the rate says", () => {
    const [save] = saves;
    const { account } = rest[0]!.saved;
    const half = (account.exp - KNOWN.exp) / 2;
    const less = researchGain({
      saves: [save!],
      cycles: [
        {
          ...rest[0]!,
          saved: {
            ...rest[0]!.saved,
            account: { ...account, exp: KNOWN.exp + half },
          },
        },
      ],
    })!;
    const all = researchGain({ saves: [save!], cycles: [rest[0]!] })!;
    const ratio = (1 + newest(less).gain!) / (1 + newest(all).gain!);
    expect(ratio).toBeCloseTo(0.5, 6);
    expect(less.counted.unread).toBeCloseTo(24, 3);
  });

  it("does not take the forecast of a later start", () => {
    expect(gain.forecastKept).toBe(false);
    expect(newest(gain).forecast).not.toBeNull();
  });

  it("does not hold the days before the first Research Cycle against it", () => {
    const long = saves.map(({ saved, shapes }) => ({
      saved: { ...saved, clock: saved.clock! - (20 * DAY_MS) / 1000 },
      shapes,
    }));
    expect(researchGain({ cycles: rest, saves: long })!.idleDays).toEqual([]);
  });
});

it("forecasts again with the Observations on the days they were found", () => {
  const FOUND = 27;
  const find = (account: ResearchAccount): ResearchAccount => ({
    ...account,
    observations: account.observations.map((observation, o) =>
      o === FOUND ? { ...observation, found: true } : observation
    ),
  });
  const { cycles } = playCycles(6, {
    moves: ({ account, day }) =>
      byResearchAuto({ account: day === 2 ? find(account) : account, day }),
  });
  cycles[2] = { ...cycles[2]!, rollsUsed: 9, found: [FOUND] };
  const gain = researchGain({ cycles })!;
  expect(gain.finds).toEqual([{ observation: FOUND, day: 2 }]);
  expect(gain.rows[0]!.forecastWithFinds).toBeCloseTo(
    gain.rows[0]!.forecast!,
    9
  );
  expect(newest(gain).forecastWithFinds).not.toBeCloseTo(
    newest(gain).forecast!,
    3
  );
  expect(gain.atOnce).toEqual([]);
});

describe("days without a Research Cycle", () => {
  const { cycles } = playCycles(12);
  const idle = (without: number[]) =>
    researchGain({ cycles: cycles.filter((_, i) => !without.includes(i)) })!;

  it("are listed", () => {
    const gain = idle([3, 7]);
    expect(gain.idleDays.map((at) => new Date(at).getDate())).toEqual([26, 30]);
    expect(newest(gain).point.hours).toBeCloseTo(288, 3);
    expect(gainWords(gain).join("\n")).toContain(
      "Days without a Research Cycle: 2 (2026-12-26, 2026-12-30)."
    );
  });
});

it("counts the EXP the game lost by a restart once", () => {
  const { cycles } = playCycles(3);
  // The game was a day ahead when it went back to the Save of day 1.
  const lost = { ...cycles[2]!, start: cycles[1]!.start + HOUR_MS };
  lost.saved = { ...lost.saved, clock: lost.start / 1000 };
  const again = [cycles[0]!, lost, ...cycles.slice(1)].map((cycle, i) =>
    i < 2
      ? cycle
      : cycleOf(cycle.saved.account, cycle.start + 2 * HOUR_MS, {
          saved: {
            ...cycle.saved,
            clock: cycle.saved.clock! + 2 * 3600,
          },
        })
  );
  const { point } = newest(researchGain({ cycles: again })!);
  expect(point.hours).toBeCloseTo(72, 3);
  expect(point.earned / untouchedFor(72)).toBeCloseTo(1, 6);
});

it("counts nothing for either side while another character plays", () => {
  const { cycles } = playCycles(3);
  cycles[1] = {
    ...cycles[1]!,
    saved: { ...cycles[1]!.saved, character: 5 },
  };
  const gain = researchGain({ cycles })!;
  expect(gain.notCounted).toBe(2);
  expect(newest(gain).point.hours).toBeCloseTo(24, 3);
  expect(newest(gain).gain).toBeCloseTo(0, 6);
});

it("has nothing to compare with one Save", () => {
  expect(researchGain({ cycles: [cycleOf(KNOWN, START)] })).toBeNull();
});

describe("the lines that apply at once", () => {
  const twoDays = () => playCycles(2).cycles;

  it("a rate that stopped the layout changes", () => {
    const cycles = twoDays();
    cycles[1] = {
      ...cycles[1]!,
      formulaOff: { predicted: 1000, read: 1020 },
    };
    const gain = researchGain({ cycles })!;
    expect(gain.atOnce).toMatchObject([
      { line: "formulaOff", at: cycles[1].start },
    ]);
    expect(gainWords(gain).join("\n")).toContain("(+2.0%, ");
    // Those kept before say nothing of it.
    expect(gain.checked).toEqual({ formula: 1, paid: 2 });
  });

  it("an EXP that was not paid as the rate says", () => {
    const cycles = twoDays();
    const { saved } = cycles[2]!;
    const less = KNOWN.exp + (saved.account.exp - KNOWN.exp) * 0.95;
    cycles[2] = {
      ...cycles[2]!,
      saved: { ...saved, account: { ...saved.account, exp: less } },
    };
    const gain = researchGain({ cycles })!;
    expect(gain.atOnce).toMatchObject([{ line: "paidOff" }]);
    expect(gainWords(gain).join("\n")).toContain("the count goes on");
  });
});

describe("the verdicts", () => {
  const played = playCycles(31, { moves: byResearchAuto });
  const gain = researchGain({ cycles: played.cycles })!;
  const verdictsOf = (of: ResearchGain) =>
    of.verdicts.map(({ verdict, result, lines }) => ({
      verdict,
      result,
      lines: lines.map(({ line }) => line),
    }));

  it("come after 336 and 720 paid hours, and Research Auto passes", () => {
    expect(verdictsOf(gain)).toEqual([
      { verdict: "first", result: "passed", lines: [] },
      { verdict: "final", result: "passed", lines: [] },
    ]);
    const hours = gain.verdicts.map(({ point }) => point.hours);
    expect(hours[0]).toBeCloseTo(336, 6);
    expect(hours[1]).toBeCloseTo(720, 6);
    // ADR 0056: about +30% at day 30.
    expect(gain.rows.at(-1)!.gain).toBeGreaterThan(0.25);
  });

  it("are not proven with more than 3 days without a Research Cycle in 30", () => {
    // The days count, not the account: this one is quick to plan (#661).
    const { cycles } = playCycles(31, {
      from: withFewFound(KNOWN),
      moves: byResearchAuto,
    });
    const without = (days: number[]) =>
      researchGain({
        cycles: cycles.filter((_, i) => !days.includes(i)),
      })!;
    expect(verdictsOf(without([4, 9, 20])).map(({ result }) => result)).toEqual(
      ["passed", "passed"]
    );
    const four = without([4, 9, 20, 25]);
    expect(verdictsOf(four).map(({ result }) => result)).toEqual([
      "passed",
      "notProven",
    ]);
    expect(gainWords(four).join("\n")).toContain("NOT PROVEN");
  });

  it("fail a layout that is no better than the untouched one", () => {
    const { cycles } = playCycles(31, { from: withFewFound(KNOWN) });
    const same = researchGain({ cycles })!;
    const [first, final] = verdictsOf(same);
    expect(first!.lines).not.toContain("rateBelow");
    expect(final).toEqual({
      verdict: "final",
      result: "failed",
      lines: ["totalNotAbove", "belowForecast"],
    });
  });

  it("fail a rate still below the untouched one after 336 hours", () => {
    // One Magnifying Glass is taken off and never put back.
    const without = {
      ...KNOWN,
      lenses: KNOWN.lenses.map((lens, i) =>
        i === 0 ? { ...lens, observation: null } : lens
      ),
    };
    const worse = researchGain({
      cycles: playCycles(15, {
        moves: ({ account }) => ({ ...account, lenses: without.lenses }),
      }).cycles,
    })!;
    expect(verdictsOf(worse)[0]).toMatchObject({
      verdict: "first",
      result: "failed",
      lines: expect.arrayContaining(["rateBelow"]),
    });
  });

  it("ask the supervisor when investing did not pay", () => {
    const cycles = playCycles(31, {
      moves: ({ account, day }) =>
        // One move that pays a little, and no more.
        day === 0 ? little(account) : account,
    }).cycles;
    const poor = researchGain({ cycles })!;
    expect(verdictsOf(poor)[1]!.lines).toContain("investingDidNotPay");
    expect(verdictsOf(poor)[1]!.result).toBe("unclear");
  });
});

/** The known account with one Lens moved to earn a little more. */
const little = (account: ResearchAccount): ResearchAccount => {
  const rate = (lenses: ResearchAccount["lenses"]) =>
    playForward({ ...account, lenses }, MULTIPLIER, 720).value.earned;
  const now = rate(account.lenses);
  for (let i = 0; i < account.lenses.length; i++) {
    for (let observation = 0; observation < 26; observation++) {
      const lenses = account.lenses.map((lens, slot) =>
        slot === i ? { ...lens, observation } : lens
      );
      const by = rate(lenses) / now - 1;
      if (by > 0.005 && by < 0.05) {
        return { ...account, lenses };
      }
    }
  }
  throw new Error("no such move");
};
