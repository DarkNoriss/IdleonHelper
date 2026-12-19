import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import { TIER_TO_KNOWLEDGE_CAT } from "@/parsers/sushi-station-formulas";
import sampleSave from "../../../docs/game-data/sample-save.json";
import { defaultContext, parseBoard } from "./board";
import { knowledgeModelFromSave, knowledgeTerm } from "./knowledge";
import { FIRE, objectiveFor, type StationModel } from "./optimizer";
import { plan } from "./planner";

const sample = () => knowledgeModelFromSave(parseSushiStation(sampleSave)!);

/** 1-based Tiers of a Knowledge category (Tiers 60-64 are bucks). */
const tiersOf = (cat: number): number[] =>
  Array.from({ length: 64 }, (_, i) => i + 1).filter(
    (tier) => (TIER_TO_KNOWLEDGE_CAT[tier - 1] ?? 0) === cat
  );

describe("knowledgeModelFromSave: Knowledge worth per Tier", () => {
  it("ranks Tiers 60-63 above every lower Tier on the Sample Save", () => {
    const { worth } = sample();
    const top = [60, 61, 62, 63].map((tier) => worth(tier));
    const below = Array.from({ length: 59 }, (_, i) => worth(i + 1));
    expect(Math.min(...top)).toBeGreaterThan(Math.max(...below));
    expect(Math.max(...below)).toBeGreaterThan(0);
    // The #245 write-up: Tier 28 (x fuel gen) is worth 8.3e-7 per EXP.
    expect(worth(28)).toBeCloseTo(8.3e-7, 8);
  });

  it("is 0 for Knowledge EXP (1), free Shaker (5), Perfecto (10) and Tier 58", () => {
    const { worth } = sample();
    for (const tier of [...tiersOf(1), ...tiersOf(5), ...tiersOf(10), 58]) {
      expect(worth(tier)).toBe(0);
    }
  });

  it("counts every other category", () => {
    const { worth } = sample();
    for (const cat of [0, 2, 3, 4, 6, 7, 8, 9]) {
      for (const tier of tiersOf(cat).filter((t) => t !== 58)) {
        expect(worth(tier)).toBeGreaterThan(0);
      }
    }
  });

  it("a bucks Tier is worth the next level's ln gain over the level's EXP", () => {
    // Tier 1 (bucks) at Lv 15, Perfecto: +20 x 2 x 1 = 40 % on top of the
    // bucks Knowledge total; the level costs (3 + 15 + 15^1.5) x 1.5^13 EXP.
    const { worth, totals } = sample();
    const k0 = totals[0]!;
    const gain = Math.log((100 + k0 + 40) / (100 + k0));
    const cost = (18 + 15 ** 1.5) * 1.5 ** 13;
    expect(worth(1)).toBeCloseTo(gain / cost, 15);
  });
});

describe("knowledgeModelFromSave: EXP per Creation", () => {
  it("on the Sample Save: 2nd Degree Searing 127 gives 13.7 base EXP, times the Knowledge EXP total", () => {
    const { expPerCreation, totals } = sample();
    expect(expPerCreation(false)).toBeCloseTo(13.7 * (1 + totals[1]! / 100), 9);
  });

  it("matches the #245 write-up: 98 EXP, 216 in a Lithium column", () => {
    const { expPerCreation } = sample();
    expect(Math.round(expPerCreation(false))).toBe(98);
    expect(Math.round(expPerCreation(true))).toBe(216);
  });

  it("is x(1 + Fire effect base) in a Lithium column", () => {
    const { expPerCreation, fireEffectBase } = sample();
    expect(fireEffectBase).toBeGreaterThan(1);
    expect(expPerCreation(true) / expPerCreation(false)).toBeCloseTo(
      1 + fireEffectBase,
      9
    );
  });
});

describe("Knowledge in the planner objective", () => {
  const model: StationModel = {
    maxCookTier: 36,
    fuelCap: 1e12,
    fuelGenBase: 100,
    slotEffectBase: 1,
    fireEffectBase: 1,
    firesOwned: [FIRE.charcoal, FIRE.barium, FIRE.lithium],
  };
  /** Every Tier worth 1e-3 per EXP; 1 EXP a Creation, 2 in a Lithium column. */
  const knowledge = {
    worth: () => 1e-3,
    expPerCreation: (lithium: boolean) => (lithium ? 2 : 1),
  };
  const pinkSecond = [FIRE.barium, FIRE.lithium, ...Array(13).fill(-1)];
  const noWind = defaultContext(40, { wind: false, comboMeter: false });

  it("keeps the sushi of a pair in the Lithium column: the Creation lands there", () => {
    const board = parseBoard(["5 5"], pinkSecond);
    const term = knowledgeTerm(knowledge, 1000);
    const inputs = { board, model, cookTier: 10, fuel: 0 };
    const result = plan(board, noWind, objectiveFor("auto", inputs, [term]), {
      depth: 1,
      width: 8,
    });
    expect(result.kind === "plan" && result.steps.map((s) => s.to)).toEqual([
      1,
    ]);
    // 2 EXP x 1e-3 x 1000 Progress/h x 24 h.
    expect(result.kind === "plan" && result.score[0]).toBeCloseTo(48, 9);
  });

  it("counts each Wind lift as a Creation in its own column", () => {
    const wind = defaultContext(40, { wind: true, comboMeter: false });
    const board = parseBoard(["5 5 3"], pinkSecond);
    const term = knowledgeTerm(knowledge, 1);
    const inputs = { board, model, cookTier: 10, fuel: 0 };
    const result = plan(board, wind, objectiveFor("auto", inputs, [term]), {
      depth: 1,
      width: 8,
    });
    // Target 1 (pink, 2 EXP) and the lift at 2 (unlit, 1 EXP), plus the
    // lift's Progress 2^(3-1).
    expect(result.kind === "plan" && result.steps.map((s) => s.to)).toEqual([
      1,
    ]);
    expect(result.kind === "plan" && result.score[0]).toBeCloseTo(
      4 + 3 * 1e-3 * 24,
      9
    );
  });

  it("ranks it after the first key under Push tier and Combo record", () => {
    const board = parseBoard(["5 5"], pinkSecond);
    const term = knowledgeTerm(knowledge, 1000);
    const inputs = { board, model, cookTier: 10, fuel: 0 };
    for (const priority of ["push-tier", "combo-record"] as const) {
      const result = plan(
        board,
        noWind,
        objectiveFor(priority, inputs, [term]),
        {
          depth: 1,
          width: 8,
        }
      );
      expect(result.kind === "plan" && result.score[1]).toBeCloseTo(48, 9);
    }
  });
});
