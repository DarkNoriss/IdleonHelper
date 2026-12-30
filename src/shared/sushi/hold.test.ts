import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import { SUSHI_UPGRADE } from "@/parsers/sushi-station-formulas";
import sampleSave from "../../../docs/game-data/sample-save.json";
import {
  type Board,
  contextFromSave,
  defaultContext,
  formatBoard,
  parseBoard,
  sushiAt,
} from "./board";
import {
  burstHold,
  burstStart,
  burstWaitText,
  comboRecordTerm,
  cookBandLeft,
  cookBandOf,
  cookedFull,
  highestFirstBurst,
  isHeld,
  planBurst,
} from "./hold";
import { saveBoard } from "./next-steps";
import {
  COMBO_WINDOW_MS,
  msSinceRefillAfterWait,
  comboObjective,
  DEFAULT_TIMING,
  type PlanNode,
  type PlanStep,
  stepMs,
} from "./planner";
import { drag } from "./rules";

const node = (comboScore: number): PlanNode => ({
  board: parseBoard(["."]),
  context: {
    highestTierEver: 1,
    windOwned: false,
    comboMeterOwned: true,
    windCap: 0,
    topTier: 64,
  },
  steps: [],
  progressGained: 0,
  comboScore,
  merges: 0,
});

describe("comboRecordTerm", () => {
  it("counts nothing for a Combo at or below the record", () => {
    const term = comboRecordTerm(692, 100);
    expect(term(node(0))).toBe(0);
    expect(term(node(692))).toBe(0);
  });

  it("adds ln(ComboMulti(new) / ComboMulti(best)) of a day's Progress for a Combo past the record", () => {
    // ComboMulti(692) = 1 + 692^0.3 = 8.113; ComboMulti(1000) = 1 + 1000^0.3 = 8.94.
    const term = comboRecordTerm(692, 100);
    expect(term(node(1000))).toBeCloseTo(Math.log(8.943 / 8.113) * 2400, 0);
  });

  it("counts the Combo the Burst already made before this plan", () => {
    // 600 so far, the plan adds 400: 1000 against 692, as above.
    const term = comboRecordTerm(692, 100, 600);
    expect(term(node(400))).toBeCloseTo(Math.log(8.943 / 8.113) * 2400, 0);
    expect(term(node(50))).toBe(0);
  });
});

/** A seeded generator, so a failing Board can be found again. */
const rng = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
  return seed / 2 ** 31;
};

describe("planBurst", () => {
  // Twelve random full Boards, one test each: each stays well inside the
  // gate's per-test timeout however busy the machine is (ADR 0043).
  const random = rng(252);
  const boards = Array.from({ length: 12 }, () =>
    Array.from({ length: 3 }, () =>
      Array.from({ length: 15 }, () =>
        String(1 + Math.floor(random() * 8))
      ).join(" ")
    )
  );
  it.each(boards.map((rows, n) => [n + 1, rows] as const))(
    "plans one Burst on full Board %i whose every step is a legal drag and every Merge lands inside the Combo window",
    (_, rows) => {
      const board = parseBoard([...rows]);
      const context = defaultContext(20);
      const burst = planBurst(board, context, () => comboObjective(), {
        depth: 6,
        width: 16,
      });

      let at = board;
      let ctx = context;
      let sinceMerge: number | null = null;
      let combo = 0;
      for (const step of burst.steps) {
        const outcome = drag(at, ctx, step.from, step.to);
        expect(outcome.kind).toBe(step.kind);
        if (outcome.kind === "refused") {
          break;
        }
        expect(formatBoard(outcome.board)).toEqual(
          formatBoard(step.prediction)
        );
        if (outcome.kind === "merge") {
          // Its gap: the last Merge's chain wait, the steps since and its
          // own drag; its chain wait counts against the next one (#205).
          if (sinceMerge !== null) {
            expect(sinceMerge + DEFAULT_TIMING.stepMs).toBeLessThanOrEqual(
              COMBO_WINDOW_MS
            );
          }
          sinceMerge = msSinceRefillAfterWait(
            DEFAULT_TIMING,
            outcome.lifts.length
          );
        } else if (sinceMerge !== null) {
          sinceMerge += stepMs(DEFAULT_TIMING, outcome);
        }
        combo += outcome.comboScore;
        at = outcome.board;
        ctx = outcome.context;
      }
      expect(burst.comboScore).toBe(combo);
      expect(burst.merges).toBeGreaterThan(0);
      expect(formatBoard(burst.board)).toEqual(formatBoard(at));
    }
  );
});

/** The Sample Save's Board and context, Combo Meter owned or not (the Save does not own it); the Save owns the Wind. */
const sample = (owned: { comboMeter: boolean } = { comboMeter: true }) => {
  const station = parseSushiStation(sampleSave)!;
  const upgrades = [...station.upgradeLevels];
  upgrades[SUSHI_UPGRADE.comboMeter] = owned.comboMeter ? 1 : 0;
  const board = saveBoard(station);
  const discovery = (JSON.parse(sampleSave.data.Sushi) as number[][])[5]!;
  return { board, context: contextFromSave({ upgrades, discovery }, board) };
};

describe("burstHold without the Wind: the Record hold (Sample Save, 61 of 100 Slots empty, Cook tier 36)", () => {
  const { board, context: withWind } = sample();
  const context = { ...withWind, windOwned: false };
  const base = {
    board,
    context,
    band: cookBandOf(36, 1),
    priority: "auto" as const,
  };

  it("holds when the Burst on the Board cooked full beats the record", () => {
    const hold = burstHold({ ...base, record: 692 })!;
    expect(hold.plannedCombo!).toBeGreaterThan(692);
    expect(hold).toMatchObject({
      kind: "record",
      holding: true,
      filled: 39,
      owned: 100,
      record: 692,
    });
    expect(hold.decision).toBe(
      `Record hold: 39 of 100 Slots, planned ${hold.plannedCombo} vs best 692`
    );
  });

  it("Bursts every Cycle when no full Board beats the record", () => {
    const hold = burstHold({ ...base, record: 1_000_000 })!;
    expect(hold.holding).toBe(false);
    expect(hold.decision).toBe("Burst every Cycle");
    expect(hold.plannedCombo!).toBeLessThan(1_000_000);
  });

  it("always holds under the Combo record Priority", () => {
    expect(
      burstHold({ ...base, record: 1_000_000, priority: "combo-record" })!
        .holding
    ).toBe(true);
  });

  it("never holds without Combo Meter or under Push tier", () => {
    expect(
      burstHold({
        ...base,
        record: 0,
        context: { ...context, comboMeterOwned: false },
      })
    ).toBeNull();
    expect(burstHold({ ...base, record: 0, priority: "push-tier" })).toBeNull();
  });
});

describe("burstHold with the Wind: the Fill hold (ADR 0015, Sample Save, Cook tier 32)", () => {
  it("always holds under Auto, even with no Combo Meter and no record to beat", () => {
    const { board, context } = sample({ comboMeter: false });
    expect(context.windOwned).toBe(true);
    const hold = burstHold({
      board,
      context,
      band: cookBandOf(32, 1),
      record: 1_000_000,
      priority: "auto",
    })!;
    expect(hold).toMatchObject({
      kind: "fill",
      holding: true,
      filled: 39,
      owned: 100,
      plannedCombo: null,
      forecast: null,
    });
    expect(hold.decision).toBe("Fill hold: 39 of 100 Slots");
    expect(hold.reason).toContain("Heat of the East Wind");
  });

  it("holds under Combo record too, and with Combo Meter keeps the planned Combo as information", () => {
    const { board, context } = sample();
    const hold = burstHold({
      board,
      context,
      band: cookBandOf(32, 1),
      record: 1_000_000,
      priority: "combo-record",
    })!;
    expect(hold.kind).toBe("fill");
    expect(hold.holding).toBe(true);
    expect(hold.plannedCombo!).toBeGreaterThan(0);
    expect(hold.decision).toBe(
      `Fill hold: 39 of 100 Slots, planned ${hold.plannedCombo} vs best 1000000`
    );
  });

  it("says Burst on the full Board once no Slot is empty", () => {
    const { board, context } = sample({ comboMeter: false });
    const full = cookedFull(board, 32);
    expect(
      burstHold({
        board: full,
        context,
        band: cookBandOf(32, 1),
        record: 0,
        priority: "auto",
      })!.decision
    ).toBe("Burst on the full Board");
  });

  it("Push tier still Bursts every Cycle", () => {
    const { board, context } = sample();
    expect(
      burstHold({
        board,
        context,
        band: cookBandOf(32, 1),
        record: 0,
        priority: "push-tier",
      })
    ).toBeNull();
  });
});

describe("highestFirstBurst (ADR 0121)", () => {
  const ctx = defaultContext(64, { wind: true, comboMeter: true });
  /** The Tier each Merge joins, in order. */
  const joined = (board: Board, steps: readonly PlanStep[]) =>
    steps.map((s, i) =>
      sushiAt(i === 0 ? board : steps[i - 1]!.prediction, s.from)
    );

  it("opens a mostly T36 Board under a staircase T58..T37 with 36 + 36, not with the T35 at its end, and climbs to the Tier limit", () => {
    const row = (tier: number) => Array(15).fill(tier).join(" ");
    const board = parseBoard([
      "58 57 56 55 54 53 52 51 50 49 48 47 46 45 44",
      "43 42 41 40 39 38 37 36 36 36 36 36 36 36 36",
      row(36),
      row(36),
      row(36),
      "36 36 36 36 36 36 36 36 35 35 35 35 35 35 35",
    ]);
    const burst = highestFirstBurst(board, ctx, cookBandOf(35, 1));
    expect(joined(board, burst.steps).slice(0, 23)).toEqual(
      Array.from({ length: 23 }, (_, i) => 36 + i)
    );
    expect(burst.planEnds.slice(0, 3)).toEqual([8, 16, 24]);
    expect(burst.planEnds.at(-1)).toBe(burst.merges);
    expect(burst.steps.every((s) => s.kind === "merge")).toBe(true);
  });

  it("every Merge is of the highest pair the Wind can chain from; one above the Tier limit is no such pair", () => {
    // The Tier limit is 58.
    const board = parseBoard(["60 60 40 40 38 38 35 35 34 34 33 32"]);
    const { steps } = highestFirstBurst(board, ctx, cookBandOf(35, 1));
    expect(joined(board, steps)[0]).toBe(40);
    steps.forEach((s, i) => {
      const before = i === 0 ? board : steps[i - 1]!.prediction;
      const tiers = before.positions.flatMap((p) =>
        p.kind === "slot" && typeof p.sushi === "number" && p.sushi <= 58
          ? [p.sushi]
          : []
      );
      const pairs = tiers.filter((t, at) => tiers.indexOf(t) !== at);
      expect(sushiAt(before, s.from)).toBe(Math.max(...pairs));
      expect(s.from).toBeLessThan(s.to);
    });
  });

  it("ends with the Merge that lifts the last fodder; without any it makes none, but for one on a full Board, which frees a Slot", () => {
    const board = parseBoard(["41 40 40 39 38 37 36 # # #"]);
    const { steps } = highestFirstBurst(board, ctx, cookBandOf(35, 1));
    // The pair of 41 it makes is left.
    expect(steps).toHaveLength(1);
    expect(formatBoard(steps[0]!.prediction)).toEqual([
      "41 . 41 40 39 38 37 # # # # # # # #",
    ]);
    const noFodder = cookBandOf(33, 1);
    expect(highestFirstBurst(board, ctx, noFodder).merges).toBe(1);
    const roomy = parseBoard(["41 40 40 39 38 37 36 . # #"]);
    expect(highestFirstBurst(roomy, ctx, noFodder)).toMatchObject({
      steps: [],
      planEnds: [],
      merges: 0,
    });
  });
});

describe("burstStart (ADR 0121)", () => {
  const ctx = defaultContext(64, { wind: true, comboMeter: true });
  const range = (from: number, to: number) =>
    Array.from({ length: from - to + 1 }, (_, i) => from - i);
  /** `owned` Slots, the sushi in them from the first on. */
  const boardOf = (tiers: readonly number[], owned: number) =>
    parseBoard(
      Array.from({ length: Math.ceil(owned / 15) }, (_, r) =>
        Array.from({ length: 15 }, (_, c) => {
          const at = r * 15 + c;
          return at >= owned ? "#" : String(tiers[at] ?? ".");
        }).join(" ")
      )
    );
  const band = cookBandOf(34, 1);

  it("the live Board of #828, 1 Cook and 51 Slots empty: no Burst, though it has fodder", () => {
    const live = [...Array(20).fill(64), ...range(60, 37), 36, 36, 36, 35, 33];
    const board = boardOf(live, 100);
    expect(cookBandLeft(board, band)).toBe(2);
    const start = burstStart(board, ctx, band);
    expect(start).toMatchObject({ starts: false, empty: 51 });
    expect(start.worth!.now).toBeGreaterThan(0);
    expect(burstWaitText(start)).toBe(
      "the Board has 51 empty Slots, and a Burst on it now is worth 0 % of one on the full Board, under 75 %"
    );
  });

  it("a full Board always starts, however little fodder is on it", () => {
    for (const tail of [34, 36]) {
      const small = boardOf([...range(58, 36), 36, tail], 25);
      expect(burstStart(small, ctx, band)).toEqual({
        starts: true,
        empty: 0,
        worth: null,
      });
      expect(highestFirstBurst(small, ctx, band).merges).toBeGreaterThan(0);
    }
  });

  it("with Slots empty it starts when it is worth 75 % of the full Board's Burst, and does not go by the count of fodder", () => {
    const stairs = range(58, 37);
    const many = boardOf([...stairs, ...Array(70).fill(34)], 100);
    expect(burstStart(many, ctx, band).starts).toBe(true);
    // More fodder than a count of 20 asks for, and worth a fifth of it.
    const few = boardOf([...stairs, ...Array(22).fill(34)], 100);
    const start = burstStart(few, ctx, band);
    expect(cookBandLeft(few, band)).toBe(22);
    expect(start.worth!.now / start.worth!.full).toBeLessThan(0.75);
    expect(start.starts).toBe(false);
  });

  it("the share is 75 %: under it the pairs wait, just over it the Burst starts", () => {
    const weigh = (spareT37: number, fodder: number) => {
      const { starts, worth } = burstStart(
        boardOf(
          [
            ...range(58, 37),
            ...Array(spareT37).fill(37),
            ...Array(fodder).fill(34),
          ],
          100
        ),
        ctx,
        band
      );
      return { starts, share: worth!.now / worth!.full };
    };
    for (const [spareT37, fodder, share, starts] of [
      [0, 55, 0.62, false],
      [0, 56, 0.744, false],
      [25, 40, 0.753, true],
    ] as const) {
      const weighed = weigh(spareT37, fodder);
      expect(weighed.share).toBeCloseTo(share, 2);
      expect(weighed.starts).toBe(starts);
    }
  });

  it("no more Cook can ever be paid: it starts with any fodder, as there is nothing to wait for", () => {
    const few = boardOf([...range(58, 37), ...Array(22).fill(34)], 100);
    expect(burstStart(few, ctx, band).starts).toBe(false);
    expect(burstStart(few, ctx, band, false).starts).toBe(true);
    const noFodder = parseBoard(["41 40 40 39 38 37 36 . # #"]);
    const start = burstStart(noFodder, ctx, cookBandOf(33, 1), false);
    expect(start.starts).toBe(false);
    expect(burstWaitText(start)).toBe(
      "no fodder is left, and no Cook of this Cook tier can ever be paid"
    );
  });

  it("the order of the sushi does not matter, as the Board is sorted before a Burst", () => {
    const tiers = [...range(58, 37), ...Array(70).fill(34)];
    expect(burstStart(boardOf(tiers.toReversed(), 100), ctx, band)).toEqual(
      burstStart(boardOf(tiers, 100), ctx, band)
    );
  });

  it("no pair at or under the Tier limit: nothing starts", () => {
    expect(
      burstStart(parseBoard(["63 63 9 8 ."]), ctx, cookBandOf(4, 1)).starts
    ).toBe(false);
  });
});

describe("cookBandLeft (map #323)", () => {
  it("counts the sushi at or under the Cook band (the Cook tier and its Cook bonus) a Burst left", () => {
    const board = parseBoard(["35 36 37 .", "34 60 2 ."]);
    expect(cookBandLeft(board, cookBandOf(35, 1))).toBe(4);
    expect(cookBandLeft(board, cookBandOf(1, 1))).toBe(1);
  });
});

describe("isHeld (ADR 0035)", () => {
  it("the Fill hold's Bursts are held; a Record hold's, or none, are not", () => {
    expect(isHeld({ kind: "fill" })).toBe(true);
    expect(isHeld({ kind: "record" })).toBe(false);
    expect(isHeld(null)).toBe(false);
  });
});
