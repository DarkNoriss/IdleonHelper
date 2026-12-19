import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import { SUSHI_UPGRADE } from "@/parsers/sushi-station-formulas";
import sampleSave from "../../../docs/game-data/sample-save.json";
import {
  contextFromSave,
  defaultContext,
  formatBoard,
  parseBoard,
} from "./board";
import { saveBoard } from "./next-steps";
import {
  COMBO_WINDOW_MS,
  comboObjective,
  DEFAULT_TIMING,
  type PlanNode,
  stepMs,
} from "./planner";
import { comboRecordTerm, planBurst, recordHold } from "./record-hold";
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
  it("plans one Burst on a full Board whose every step is a legal drag and every Merge lands inside the Combo window", () => {
    const random = rng(252);
    for (let n = 0; n < 12; n++) {
      const rows = Array.from({ length: 3 }, () =>
        Array.from({ length: 15 }, () =>
          String(1 + Math.floor(random() * 8))
        ).join(" ")
      );
      const board = parseBoard(rows);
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
        const took = stepMs(DEFAULT_TIMING, outcome);
        if (outcome.kind === "merge") {
          if (sinceMerge !== null) {
            expect(sinceMerge + took).toBeLessThanOrEqual(COMBO_WINDOW_MS);
          }
          sinceMerge = 0;
        } else if (sinceMerge !== null) {
          sinceMerge += took;
        }
        combo += outcome.comboScore;
        at = outcome.board;
        ctx = outcome.context;
      }
      expect(burst.comboScore).toBe(combo);
      expect(burst.merges).toBeGreaterThan(0);
      expect(formatBoard(burst.board)).toEqual(formatBoard(at));
    }
  });
});

/** The Sample Save's Board and context with Combo Meter owned (the Save does not own it). */
const sample = () => {
  const station = parseSushiStation(sampleSave)!;
  const upgrades = [...station.upgradeLevels];
  upgrades[SUSHI_UPGRADE.comboMeter] = 1;
  const board = saveBoard(station);
  const discovery = (JSON.parse(sampleSave.data.Sushi) as number[][])[5]!;
  return { board, context: contextFromSave({ upgrades, discovery }, board) };
};

describe("recordHold on the Sample Save (61 of 100 Slots empty, Cook tier 36)", () => {
  const { board, context } = sample();
  const base = { board, context, cookTier: 36, priority: "auto" as const };

  it("holds when the Burst on the Board cooked full beats the record", () => {
    const hold = recordHold({ ...base, record: 692 })!;
    expect(hold.plannedCombo).toBeGreaterThan(692);
    expect(hold).toMatchObject({
      holding: true,
      filled: 39,
      owned: 100,
      record: 692,
    });
    expect(hold.decision).toBe(
      `Hold for a Combo record: 39 of 100 Slots, planned ${hold.plannedCombo} vs best 692`
    );
  });

  it("Bursts every Cycle when no full Board beats the record", () => {
    const hold = recordHold({ ...base, record: 1_000_000 })!;
    expect(hold.holding).toBe(false);
    expect(hold.plannedCombo).toBeLessThan(1_000_000);
  });

  it("always holds under the Combo record Priority", () => {
    expect(
      recordHold({ ...base, record: 1_000_000, priority: "combo-record" })!
        .holding
    ).toBe(true);
  });

  it("never holds without Combo Meter or under Push tier", () => {
    expect(
      recordHold({
        ...base,
        record: 0,
        context: { ...context, comboMeterOwned: false },
      })
    ).toBeNull();
    expect(
      recordHold({ ...base, record: 0, priority: "push-tier" })
    ).toBeNull();
  });
});
