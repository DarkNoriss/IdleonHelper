import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import sampleSave from "../../../docs/game-data/sample-save.json";
import {
  type Board,
  boardFromSave,
  defaultContext,
  formatBoard,
  parseBoard,
} from "./board";
import {
  autoCookTier,
  bottleneck,
  describeBottleneck,
  COOK_RATE_BUDGET,
  charcoalSum,
  cookTierOnBar,
  COOK_TIER_COOKS_PER_HOUR,
  COOK_TIER_KEEP_MARGIN,
  COOK_TIER_SECONDS_PER_COOK,
  cookTierPick,
  cookTierReason,
  cookTierText,
  FIRE,
  fireClicks,
  GAME_WINDOW_COOKS_PER_HOUR,
  GAME_WINDOW_SECONDS_PER_COOK,
  MAX_COOK_OFFSET,
  fireRule,
  fuelCost,
  fuelGen,
  greenColumns,
  heldCooksPerHour,
  heldCyclesPerHour,
  nextFire,
  objectiveFor,
  parkedLayout,
  pickCookTier,
  type StationModel,
  stationModelFromSave,
  windPaceOf,
  cookedFull,
  cookProgressPerHour,
  emptySlots as emptySlotsOf,
  fillFuelGen,
} from "./optimizer";
import { plan } from "./planner";

const sample = () => {
  const station = parseSushiStation(sampleSave)!;
  const sushi = JSON.parse(sampleSave.data.Sushi) as number[][];
  const board = boardFromSave({
    tiers: sushi[0]!,
    plates: sushi[1]!,
    fires: sushi[3]!,
  });
  return { model: stationModelFromSave(station), board, sushi };
};

/** A model with every effect at its base: Hot x1.5, green x2.5. */
const base: StationModel = {
  maxCookTier: 36,
  fuelCap: 1e12,
  fuelGenBase: 100,
  slotEffectBase: 1,
  fireEffectBase: 1,
  firesOwned: [FIRE.charcoal, FIRE.barium, FIRE.copper, FIRE.lithium],
};

/** The Board's rows cut to the first `columns` positions. */
const rowsOf = (board: Board, columns: number): string[] =>
  formatBoard(board).map((row) => row.split(" ").slice(0, columns).join(" "));

const fires = (spec: string): number[] =>
  spec.split("").map((c) => ({ g: 1, o: 0, b: 2, p: 3, k: 4, "-": -1 })[c]!);

describe("cookTierOnBar", () => {
  it("is Sushi[4][4] + 1: live (#244) the Save held 13, the fuel bar showed 14 at a cost of 25,646 and a Cook made a Tier 14", () => {
    expect(cookTierOnBar(13)).toBe(14);
    expect(fuelCost(cookTierOnBar(13))).toBeCloseTo(25_645.5, 0);
    expect(cookTierOnBar(0)).toBe(1);
    expect(cookTierOnBar(undefined)).toBe(1);
  });
});

describe("pickCookTier", () => {
  it("picks the highest Tier at or below the max Cook tier whose cost fits under the fuel cap", () => {
    // Tier 35 costs 10*1.83^34 - 34^2 = 8.37e9; Tier 36 costs 1.53e10.
    expect(pickCookTier({ maxCookTier: 36, fuelCap: 1.2e10 })).toBe(35);
    expect(pickCookTier({ maxCookTier: 36, fuelCap: 2e10 })).toBe(36);
    expect(pickCookTier({ maxCookTier: 20, fuelCap: 2e10 })).toBe(20);
  });

  it("is Tier 1 when even Tier 2 does not fit", () => {
    // Tier 1 costs 10, Tier 2 costs 17.3.
    expect(pickCookTier({ maxCookTier: 36, fuelCap: 12 })).toBe(1);
  });

  it("on the Sample Save: Superior Sushi Skillz 35 allows Tier 36, and its 1.53e10 cost fits the 4.11e10 cap", () => {
    const { model, sushi } = sample();
    expect(model.maxCookTier).toBe(36);
    // Tier 55 (Lv 14) counts as fuel cap (Research[33] has 59 entries, #249).
    expect(model.fuelCap).toBeCloseTo(4.107e10, -8);
    expect(pickCookTier(model)).toBe(36);
    // The player's own Cook tier on the bar is 3.
    expect(sushi[4]![4]).toBe(3);
  });
});

/** The limited mode (#267): the Cook rate budget of ADR 0015. */
const limited = (m: StationModel): StationModel => ({
  ...m,
  cookRateBudget: COOK_RATE_BUDGET,
});

describe("cookTierPick with Heat of the East Wind (ADR 0015)", () => {
  it("limited mode, on the Sample Save, Wind owned: 4 Tiers below c*, Tier 32 at about 107 Cooks an hour", () => {
    const sampled = sample();
    const board = sampled.board;
    const model = limited(sampled.model);
    expect(model.windOwned).toBe(true);
    const pick = autoCookTier(model, board);
    expect(pick.highest).toBe(36);
    expect(pick.offset).toBe(4);
    expect(pick.tier).toBe(32);
    expect(pick.cooksPerHour!).toBeGreaterThan(100);
    expect(pick.cooksPerHour!).toBeLessThanOrEqual(COOK_RATE_BUDGET);
    // The ADR's "about 107" is the study's measured rate; the formula gives 106.
    expect(Math.round(pick.cooksPerHour!)).toBe(106);
    // Tier 31 would take more Cooks an hour than the budget.
    expect(fuelGen(model, board) / fuelCost(31)).toBeGreaterThan(
      COOK_RATE_BUDGET
    );
    expect(pickCookTier(model, windPaceOf(model, board))).toBe(32);
    // The default has no budget: as deep as the study measured, c* - 6.
    expect(autoCookTier(sampled.model, board).tier).toBe(30);
    expect(cookTierText(pick)).toBe(
      "Cook tier 32 (c* - 4): 106 Cooks an hour within the budget of 120"
    );
  });

  it("on the Sample Save without the Wind: c*, Tier 36", () => {
    const { model, board } = sample();
    const noWind = { ...model, windOwned: false };
    expect(windPaceOf(noWind, board)).toBeNull();
    const pick = autoCookTier(noWind, board);
    expect(pick).toEqual({
      tier: 36,
      highest: 36,
      offset: 0,
      cooksPerHour: null,
      budget: null,
    });
    expect(cookTierText(pick)).toBe("Cook tier 36");
  });

  it("limited mode, a fuel-rich account whose c* alone is over the budget: k = 0", () => {
    const { board, model: sampled } = sample();
    const model = limited(sampled);
    // A cap that holds hundreds of Cooks, so the generation sets the rate.
    const rich = { ...model, fuelGenBase: fuelCost(36) * 500, fuelCap: 1e13 };
    const pick = autoCookTier(rich, board);
    expect(pick.tier).toBe(36);
    expect(pick.offset).toBe(0);
    expect(pick.cooksPerHour!).toBeGreaterThan(COOK_RATE_BUDGET);
    expect(cookTierText(pick)).toBe(
      "Cook tier 36 (c*): 500 Cooks an hour over the budget of 120"
    );
  });

  it("a cap that holds 1.5 Cooks of c* and refills inside the 1-minute floor counts what the cap holds (#244 pass 2, #262): k = 1, 2 Cooks a Cycle", () => {
    // Live: c* = Tier 37 under a cap of 4.28e10 (1.52 Cooks), 157 Cooks an
    // hour of generation. A held Cycle sleeps the 1-minute floor and takes
    // about 5 s, so it cooks 1 sushi of Tier 37: 55 an hour, not 157.
    const model = { maxCookTier: 37, fuelCap: 4.28e10 };
    const gen = 157 * fuelCost(37);
    expect(heldCyclesPerHour(gen, model.fuelCap)).toBeCloseTo(3600 / 65, 6);
    expect(heldCooksPerHour(37, gen, model.fuelCap)).toBeCloseTo(55.4, 1);
    const pick = cookTierPick(model, {
      fuelGen: gen,
      budget: COOK_RATE_BUDGET,
    });
    expect(pick.highest).toBe(37);
    expect(pick.offset).toBe(1);
    expect(pick.tier).toBe(36);
    // The cap holds 2 Cooks of Tier 36 a Cycle: about 110 an hour.
    expect(Math.floor(model.fuelCap / fuelCost(36))).toBe(2);
    expect(pick.cooksPerHour!).toBeCloseTo(110.8, 1);
    expect(pick.capBound).toBe(true);
    // Tier 35: 5 a Cycle, 277 an hour, over the budget.
    expect(heldCooksPerHour(35, gen, model.fuelCap)).toBeGreaterThan(
      COOK_RATE_BUDGET
    );
    expect(cookTierText(pick)).toBe(
      "Cook tier 36 (c* - 1): 111 Cooks an hour within the budget of 120"
    );
    expect(cookTierReason(pick, model)).toContain(
      "the cap holds 2 Cooks of Tier 36 a Cycle"
    );
  });

  it("limited mode, a cap that holds every Cook of the hour: the generation sets the rate, as before", () => {
    const { board, model: sampled } = sample();
    const model = limited(sampled);
    const pick = autoCookTier(model, board);
    expect(pick.capBound).toBe(false);
    expect(pick.cooksPerHour!).toBeCloseTo(
      fuelGen(model, board) / fuelCost(32),
      6
    );
  });

  it("never below Tier 1, and no offset when nothing generates fuel", () => {
    const model = { maxCookTier: 5, fuelCap: 1e6 };
    const budget = COOK_RATE_BUDGET;
    expect(cookTierPick(model, { fuelGen: 1, budget }).tier).toBe(1);
    expect(cookTierPick(model, { fuelGen: 0, budget }).tier).toBe(5);
    expect(cookTierPick(model, { fuelGen: 0, budget: null }).tier).toBe(5);
  });

  it("no Cook rate budget (the default, #267): as high as the fuel pays for a Cook every 1.25 s in a fill (ADR 0045, 0050)", () => {
    // c* = Tier 37 under a cap of 4.29e10, the fill's fuel 2.0e9 a second
    // (7.2e12 an hour). Tier 33's fuel comes every 1.3 s, slower than a Cook
    // every 1.25 s in a fill, so its fill would wait on fuel; Tier 32's comes
    // every 0.7 s.
    const model = { maxCookTier: 37, fuelCap: 4.29e10 };
    const pick = cookTierPick(model, { fuelGen: 7.2e12, budget: null });
    expect(pick.highest).toBe(37);
    expect(pick.tier).toBe(32);
    expect(pick.offset).toBe(5);
    expect(pick.budget).toBeNull();
    expect(COOK_TIER_SECONDS_PER_COOK).toBe(1.25);
    expect(COOK_TIER_COOKS_PER_HOUR).toBe(2880);
    expect(7.2e12 / fuelCost(33)).toBeLessThan(COOK_TIER_COOKS_PER_HOUR);
    expect(7.2e12 / fuelCost(32)).toBeGreaterThan(COOK_TIER_COOKS_PER_HOUR);
    expect(cookTierReason(pick, model)).toBe(
      "Tier 37 is the highest at or below the max Cook tier (Tier 37) whose cost, 2.81e+10 fuel, fits under the cap of 4.29e+10; with Heat of the East Wind a cheaper Cook fills the Board for less fuel and gets lifted by the Wind chains of the full-Board Burst, so the Cook tier is 5 Tiers lower, as high as the fuel pays for a Cook every 1.25 s in a fill: at the fill's fuel generation, 2.00e+9 fuel a second, Tier 32's fuel comes every 0.7 s, within a Cook every 1.25 s in a fill; Tier 33's every 1.3 s, so its fill would wait on fuel"
    );
  });

  it("the Cooks an hour the pick reports stay the Game window's 2 s a Cook (ADR 0050): so do the Cooks behind the Knowledge rate from Cooks", () => {
    const model = { maxCookTier: 37, fuelCap: 4.29e10 };
    const pick = cookTierPick(model, { fuelGen: 7.2e12, budget: null });
    expect(GAME_WINDOW_SECONDS_PER_COOK).toBe(2);
    expect(GAME_WINDOW_COOKS_PER_HOUR).toBe(1800);
    expect(pick.cooksPerHour).toBe(GAME_WINDOW_COOKS_PER_HOUR);
    expect(pick.capBound).toBe(true);
    expect(cookTierText(pick)).toBe(
      "Cook tier 32 (c* - 5): 1800 Cooks an hour, no Cook rate budget"
    );
    // A kept bar's fuel pays for more than 1,800 Cooks too: still 1,800.
    const kept = cookTierPick(
      { maxCookTier: 37, fuelCap: 4.45e10 },
      { fuelGen: 3.5e9 * 3600, budget: null },
      34
    );
    expect(kept.kept).toBe(true);
    expect(kept.cooksPerHour).toBe(GAME_WINDOW_COOKS_PER_HOUR);
  });

  it("no Cook rate budget and little fuel: never deeper than the study measured, c* - 6", () => {
    const model = { maxCookTier: 37, fuelCap: 4.29e10 };
    const pick = cookTierPick(model, { fuelGen: 1e9, budget: null });
    expect(pick.offset).toBe(MAX_COOK_OFFSET);
    expect(MAX_COOK_OFFSET).toBe(6);
    expect(pick.tier).toBe(31);
    expect(pick.capBound).toBe(false);
    expect(cookTierReason(pick, model)).toContain(
      "no deeper than the 6 Tiers the study measured"
    );
  });

  it("at c* - 6 with fuel between the pick's pace and the window's: the reason says the pace is not kept", () => {
    // Tier 31's fuel every 1.6 s: slower than 1.25 s, faster than 2 s.
    const model = { maxCookTier: 37, fuelCap: 4.29e10 };
    const pick = cookTierPick(model, {
      fuelGen: (3600 / 1.6) * fuelCost(31),
      budget: null,
    });
    expect(pick.tier).toBe(31);
    expect(pick.cooksPerHour).toBe(GAME_WINDOW_COOKS_PER_HOUR);
    expect(cookTierReason(pick, model)).toContain(
      "Tier 31's fuel comes every 1.6 s, slower than a Cook every 1.25 s in a fill"
    );
  });

  it("no Cook rate budget and c* alone faster than the pick's pace: c*, and the fuel past the window waits at the cap", () => {
    const model = { maxCookTier: 20, fuelCap: 1e12 };
    const pick = cookTierPick(model, {
      fuelGen: fuelCost(20) * 3000,
      budget: null,
    });
    expect(pick.tier).toBe(20);
    expect(pick.cooksPerHour).toBe(GAME_WINDOW_COOKS_PER_HOUR);
    expect(pick.capBound).toBe(true);
    expect(cookTierReason(pick, model)).toContain(
      "as fast as a Cook every 1.25 s in a fill, so no lower"
    );
  });

  describe("on soak 11's account the pick is Tier 34, and a bar on 35 comes down (#358, ADR 0050)", () => {
    // The #244 soak 11: c* = Tier 37 under a cap of 4.45e10.
    const model = { maxCookTier: 37, fuelCap: 4.45e10 };
    /** The fill's generation, fuel a second, as the soak logged it. */
    const perSecond = (fuel: number) => ({
      fuelGen: fuel * 3600,
      budget: null,
    });

    it("c* is 37", () => {
      expect(cookTierPick(model, perSecond(4.72e9)).highest).toBe(37);
    });

    it("at 4.72e9 fuel a second it picks 34, not 35: 35's fuel comes every 1.8 s", () => {
      expect(cookTierPick(model, perSecond(4.72e9)).tier).toBe(34);
      expect(cookTierPick(model, perSecond(4.72e9), 34).tier).toBe(34);
      expect(fuelCost(35) / 4.72e9).toBeCloseTo(1.78, 2);
    });

    it("a bar on 35 at 4.04e9 comes down to the pick: 35's fuel every 2.1 s, past 1.375 s", () => {
      const pick = cookTierPick(model, perSecond(4.04e9), 35);
      expect(pick.tier).toBe(34);
      expect(pick.kept).toBeUndefined();
    });

    it("at 3.5e9 a bar on 34 stays (its fuel every 1.31 s), and with no bar the pick is 33", () => {
      expect(COOK_TIER_KEEP_MARGIN).toBe(1.1);
      const pick = cookTierPick(model, perSecond(3.5e9), 34);
      expect(pick.tier).toBe(34);
      expect(pick.offset).toBe(3);
      expect(pick.kept).toBe(true);
      expect(pick.picked).toBe(33);
      expect(cookTierPick(model, perSecond(3.5e9)).tier).toBe(33);
      expect(cookTierReason(pick, model)).toBe(
        "Tier 37 is the highest at or below the max Cook tier (Tier 37) whose cost, 2.81e+10 fuel, fits under the cap of 4.45e+10; with Heat of the East Wind a cheaper Cook fills the Board for less fuel and gets lifted by the Wind chains of the full-Board Burst, so the Cook tier is 3 Tiers lower; the fuel bar shows Tier 34 and it stays: at the fill's fuel generation, 3.50e+9 fuel a second, its fuel comes every 1.3 s, within 1.1x of a Cook every 1.25 s in a fill, so the pick of Tier 33 does not clearly beat it, and the way down would be 36 clicks on the fuel bar"
      );
    });

    it("a bar on 34 comes down once its fuel is slower than 1.375 s", () => {
      // 34's fuel every 1.4 s.
      const pick = cookTierPick(model, perSecond(fuelCost(34) / 1.4), 34);
      expect(pick.tier).toBe(33);
      expect(pick.kept).toBeUndefined();
    });

    it("at 6.8e9 it picks 35: its fuel every 1.23 s", () => {
      expect(cookTierPick(model, perSecond(6.8e9)).tier).toBe(35);
    });

    it("follows the pick up: a lower bar makes about the same Cooks, each worth less", () => {
      expect(cookTierPick(model, perSecond(4.72e9), 33).tier).toBe(34);
    });

    it("keeps only a bar within the margin, never above c*", () => {
      expect(cookTierPick(model, perSecond(4.72e9), 36).tier).toBe(34);
      expect(cookTierPick(model, perSecond(6.8e9), 38).tier).toBe(35);
    });

    it("holds Tier 34 through soak 11's fills (4.0e9-4.7e9 fuel a second), from the bar the soak left at 35 too", () => {
      const fills = [4.72e9, 3.99e9, 4.04e9, 4.3e9, 4.1e9, 4.6e9];
      for (const start of [34, 35, 33]) {
        let bar = start;
        const cooked = fills.map((g) => {
          bar = cookTierPick(model, perSecond(g), bar).tier;
          return bar;
        });
        expect(cooked).toEqual(fills.map(() => 34));
      }
    });

    it("leaves the limited mode's budget alone", () => {
      const budget = { ...perSecond(4.72e9), budget: 120 };
      expect(cookTierPick(model, budget, 30).tier).toBe(
        cookTierPick(model, budget).tier
      );
    });
  });

  describe("under the Fill hold the pick is paced by the fill (ADR 0040, #340)", () => {
    // The live account of the #244 soak 6: c* = Tier 37 under a cap of
    // 4.3e10, on a 100-Slot Board whose first 5 columns are Charcoal. The
    // Fire effect base and the generation's base are set so the Boards a
    // held Burst left in Cycles 10 and 9 read 6.4e8 and 1.8e9 fuel a second,
    // as the soak logged; the leftovers are Tier 40, as a Burst leaves them.
    const a = 0.0234;
    const model: StationModel = {
      maxCookTier: 37,
      fuelCap: 4.3e10,
      fuelGenBase: (6.4e8 * 3600) / (1 + 200 * a),
      slotEffectBase: 1,
      fireEffectBase: a * 100,
      firesOwned: [FIRE.charcoal, FIRE.barium],
      windOwned: true,
    };
    const leftOn = (rows: string[], fireRow = "ooooogggggggggg"): Board => {
      const empty = ". . . . . . . . . . . . . . .";
      const filled = [...rows, ...Array<string>(6).fill(empty)].slice(0, 6);
      return parseBoard([...filled, ". . . . . . . . . ."], fires(fireRow));
    };
    const row = (n: number): string =>
      Array.from({ length: 15 }, (_, i) => (i < n ? "40" : ".")).join(" ");
    /** Cycle 10: a long held Burst left 15 sushi, 5 on Charcoal. */
    const cycle10 = leftOn([row(15)]);
    /** Cycle 9: the Burst left 38 sushi, 16 on Charcoal. */
    const cycle9Rows = [
      row(15),
      row(15),
      "40 40 40 40 40 40 40 . . . . . . . .",
      "40 . . . . . . . . . . . . . .",
    ];
    const cycle9 = leftOn(cycle9Rows);
    const perSecond = (board: Board): number => fuelGen(model, board) / 3600;

    it("the Boards read as the soak logged them, 100 Slots each", () => {
      expect(emptySlotsOf(cycle10)).toBe(85);
      expect(emptySlotsOf(cycle9)).toBe(62);
      expect(perSecond(cycle10)).toBeCloseTo(6.4e8, -6);
      expect(perSecond(cycle9)).toBeCloseTo(1.8e9, -7);
    });

    it("the pace is the fill's, between the Board as read and the same Board cooked full", () => {
      const pick = autoCookTier(model, cycle10, 34);
      const full = perSecond(cookedFull(cycle10, 34));
      expect(pick.fuelGen! / 3600).toBeGreaterThan(perSecond(cycle10));
      expect(pick.fuelGen! / 3600).toBeLessThan(full);
      expect(pick.fuelGen! / 3600).toBeCloseTo(1.63e9, -7);
      // Tier 34's fuel every 2.8 s and 33's every 1.5 s, both slower than
      // a Cook every 1.25 s (ADR 0050), so 32.
      expect(pick.tier).toBe(32);
    });

    it("a Board as Cycle 9 left it pays for Tier 33's pace, not 34's (ADR 0050)", () => {
      const pick = autoCookTier(model, cycle9, 34);
      // Tier 34's fuel every 1.8 s, past 1.375 s; 33's every 1.0 s.
      expect(pick.tier).toBe(33);
      expect(pick.kept).toBeUndefined();
      expect(pick.fuelGen! / 3600).toBeCloseTo(2.56e9, -7);
    });

    it("reads the Fires it is given: the same Board with every column but one orange picks higher (ADR 0045, soak 7)", () => {
      // Soak 7: Cycle 1 set 12 Fires orange, and the pick of Cycle 2 still
      // read the Save's purple ones.
      const orange = leftOn(cycle9Rows, "ogooooooooooooo");
      expect(perSecond(orange)).toBeGreaterThan(2 * perSecond(cycle9));
      expect(autoCookTier(model, orange, 34).tier).toBeGreaterThan(
        autoCookTier(model, cycle9, 34).tier
      );
    });

    it("without a Tier on the bar, cooks full at the pick from the read Board's generation", () => {
      const own = cookTierPick(model, {
        fuelGen: fuelGen(model, cycle10),
        budget: null,
      }).tier;
      expect(own).toBe(31);
      expect(windPaceOf(model, cycle10)!.fuelGen).toBeCloseTo(
        windPaceOf(model, cycle10, own)!.fuelGen,
        0
      );
    });

    it("a full Board's pace is its own generation", () => {
      const full = cookedFull(cycle10, 34);
      expect(windPaceOf(model, full, 34)!.fuelGen).toBe(fuelGen(model, full));
      expect(fillFuelGen(5, 5)).toBe(5);
      expect(fillFuelGen(0, 5)).toBe(0);
      // The log mean of 1 and e is e - 1.
      expect(fillFuelGen(1, Math.E)).toBeCloseTo(Math.E - 1, 12);
    });

    it("leaves the limited mode's pick alone: paced by the Board as read", () => {
      const budgeted = limited(model);
      expect(windPaceOf(budgeted, cycle10, 34)).toEqual({
        fuelGen: fuelGen(model, cycle10),
        budget: COOK_RATE_BUDGET,
      });
      expect(autoCookTier(budgeted, cycle10, 34)).toEqual(
        cookTierPick(budgeted, {
          fuelGen: fuelGen(model, cycle10),
          budget: COOK_RATE_BUDGET,
        })
      );
    });

    it("Progress from the Cooks still grows with the fuel under a paced pick, so Charcoal keeps its worth (ADR 0045, 0050)", () => {
      const pick = autoCookTier(model, cycle9);
      expect(pick.tier).toBe(33);
      expect(pick.capBound).toBe(true);
      expect(cookProgressPerHour(model, cycle9)).toBeCloseTo(
        (pick.fuelGen! / fuelCost(33)) * 2 ** 32,
        -10
      );
    });
  });

  it("the budget is a parameter: a bigger one goes deeper", () => {
    const { model, board } = sample();
    const gen = fuelGen(model, board);
    expect(pickCookTier(model, { fuelGen: gen, budget: 400 })).toBe(30);
  });
});

describe("bottleneck", () => {
  it("fuel below the Cook's cost: fuel, with the ETA at the generation rate", () => {
    expect(
      bottleneck({ fuel: 400, cost: 1000, gen: 300, cap: 5000, emptySlots: 4 })
    ).toEqual({ kind: "fuel", etaHours: 2 });
  });

  it("fuel covers the Cook but no Slot is empty: Slots, with the hours until the cap", () => {
    expect(
      bottleneck({ fuel: 2000, cost: 1000, gen: 300, cap: 5000, emptySlots: 0 })
    ).toEqual({ kind: "slots", urgencyHours: 10 });
  });

  it("an empty Slot and the fuel for it: nothing holds the next Cook", () => {
    expect(
      bottleneck({ fuel: 2000, cost: 1000, gen: 300, cap: 5000, emptySlots: 1 })
    ).toEqual({ kind: "none" });
  });

  it("no empty Slot and too little fuel: fuel, since only time makes fuel", () => {
    expect(
      bottleneck({ fuel: 100, cost: 1000, gen: 300, cap: 5000, emptySlots: 0 })
    ).toEqual({ kind: "fuel", etaHours: 3 });
  });

  it("a full Board under the Fill hold with no Cook rate budget: fuel, since the next Burst frees the Slots at once (ADR 0052)", () => {
    const state = {
      fuel: 2000,
      cost: 1000,
      gen: 300,
      cap: 5000,
      emptySlots: 0,
      fillHold: true,
    };
    expect(bottleneck(state)).toEqual({ kind: "fuel", etaHours: 0 });
    expect(describeBottleneck(bottleneck(state), state)).toBe(
      "fuel is the Bottleneck: the Board is full, the Fill hold's next Burst frees its Slots and the fill after it waits on fuel"
    );
    expect(bottleneck({ ...state, emptySlots: 1 })).toEqual({ kind: "none" });
  });

  it("generation counts the Charcoal of the read Board: +1 % per Tier above an orange Fire", () => {
    const board = parseBoard(["10 20 30", "5 . 7"], fires("ogo------------"));
    // Orange column 0 holds 10 + 5, column 2 holds 30 + 7: 52 %.
    expect(charcoalSum(board, 1)).toBe(52);
    expect(fuelGen(base, board)).toBeCloseTo(152, 9);
    expect(fuelGen({ ...base, fireEffectBase: 1.5 }, board)).toBeCloseTo(
      178,
      9
    );
  });
});

describe("parkedLayout", () => {
  it("pairs the highest sushi with the best Plate x Fire Slots, leftovers into orange columns, empty Slots outside them", () => {
    const board = parseBoard(
      ["3 9 . 7h 1", "5 . 2 8 ."],
      fires("ogoo-----------")
    );
    // m: column 1 green (2.5), r0c3 Hot (1.5); orange columns 0, 2, 3 next.
    const parked = parkedLayout(board, base).board;
    expect(rowsOf(parked, 5)).toEqual(["5 9 3 7h .", "2 8 1 . ."]);
  });

  it("on the Sample Save: every Tier-60 sits on a Hot Plate in green columns 5 and 6 first", () => {
    const { model, board } = sample();
    const green = greenColumns(board, model);
    expect(green.columns).toEqual([5, 6]);
    expect(green.share).toBeGreaterThanOrEqual(0.99);
    const parked = parkedLayout(
      {
        ...board,
        fires: board.fires.map((_, c) => (c === 5 || c === 6 ? 1 : 0)),
      },
      model
    ).board;
    // Hot Plates in columns 5 and 6: r1 and r2.
    for (const at of [20, 21, 35, 36]) {
      const p = parked.positions[at]!;
      expect(p.kind === "slot" && p.sushi).toBe(60);
    }
  });

  it("leaves an Unreadable Slot where it is", () => {
    const board = parseBoard(["3 ? 9"], fires("ggg------------"));
    expect(rowsOf(parkedLayout(board, base).board, 3)).toEqual(["9 ? 3"]);
  });
});

describe("fireRule", () => {
  // Column 0 holds the top sushi on Hot Plates; the rest earn under 1 %.
  const board: Board = parseBoard(
    ["40h 3 2 1", "40h . . ."],
    fires("gggg-----------")
  );

  it("green under the fewest columns holding 99 % of sushi bucks, orange elsewhere while fuel is the Bottleneck", () => {
    const plan = fireRule(board, base, { kind: "fuel", etaHours: 1 });
    expect(plan.green.columns).toEqual([0]);
    expect(plan.fires.slice(0, 5)).toEqual([1, 0, 0, 0, -1]);
  });

  it("green everywhere when Slots are the Bottleneck", () => {
    const plan = fireRule(board, base, { kind: "slots", urgencyHours: 1 });
    expect(plan.fires.slice(0, 5)).toEqual([1, 1, 1, 1, -1]);
  });

  it("leaves the Fires alone without Barium Firelighter", () => {
    const orange = { ...board, fires: fires("oooo-----------") };
    const plan = fireRule(
      orange,
      { ...base, firesOwned: [FIRE.charcoal] },
      { kind: "fuel", etaHours: 1 }
    );
    expect(plan.fires).toEqual(orange.fires);
  });

  describe("Lithium (ADR 0013)", () => {
    const knowing = { ...base, searedKnowledgeOwned: true };

    it("pink outside the green set once Lithium Firelighter and Seared Knowledge are owned and fuel is not the Bottleneck", () => {
      const plan = fireRule(board, knowing, { kind: "slots", urgencyHours: 1 });
      expect(plan.fires.slice(0, 5)).toEqual([1, 3, 3, 3, -1]);
    });

    it("still orange there while fuel is the Bottleneck", () => {
      const plan = fireRule(board, knowing, { kind: "fuel", etaHours: 1 });
      expect(plan.fires.slice(0, 5)).toEqual([1, 0, 0, 0, -1]);
    });

    it("green there without Seared Knowledge or without Lithium Firelighter", () => {
      const slots = { kind: "slots", urgencyHours: 1 } as const;
      expect(fireRule(board, base, slots).fires.slice(0, 4)).toEqual([
        1, 1, 1, 1,
      ]);
      const noLithium = {
        ...knowing,
        firesOwned: [FIRE.charcoal, FIRE.barium],
      };
      expect(fireRule(board, noLithium, slots).fires.slice(0, 4)).toEqual([
        1, 1, 1, 1,
      ]);
    });

    it("the Sample Save owns both", () => {
      const { model } = sample();
      expect(model.searedKnowledgeOwned).toBe(true);
      expect(model.firesOwned).toContain(FIRE.lithium);
    });
  });

  it("takes the Fire for the other columns as a parameter", () => {
    const plan = fireRule(
      board,
      base,
      { kind: "slots", urgencyHours: 1 },
      () => FIRE.lithium
    );
    expect(plan.fires.slice(0, 4)).toEqual([1, 3, 3, 3]);
  });

  describe("purple Fires (ADR 0022)", () => {
    const potassium: StationModel = {
      ...base,
      firesOwned: [...base.firesOwned, FIRE.potassium],
      sparks: 0,
    };
    const fuel = { kind: "fuel", etaHours: 1 } as const;
    const slots = { kind: "slots", urgencyHours: 1 } as const;
    const purples = (f: readonly number[]): number[] =>
      f.flatMap((x, c) => (x === FIRE.potassium ? [c] : []));

    it("purple on the column whose Charcoal adds least, while its Sparks beat that Charcoal", () => {
      const plan = fireRule(board, potassium, fuel);
      expect(plan.green.columns).toEqual([0]);
      expect(purples(plan.fires)).toHaveLength(1);
      expect(plan.fires[0]).toBe(FIRE.barium);
      // The other two keep their Charcoal.
      expect(plan.fires.filter((f) => f === FIRE.charcoal)).toHaveLength(2);
    });

    it("keeps Charcoal on columns full of high Tiers while fuel is the Bottleneck", () => {
      const charcoal = parseBoard(
        ["60h 30 30 30", "60h 30 30 30"],
        fires("gggg-----------")
      );
      const plan = fireRule(charcoal, potassium, fuel);
      expect(plan.fires.slice(0, 4)).toEqual([1, 0, 0, 0]);
    });

    it("never puts purple on a green column", () => {
      const wide = parseBoard(["40h 40h 40h 40h"], fires("gggg-----------"));
      const plan = fireRule(wide, potassium, slots);
      expect(plan.green.columns).toEqual([0, 1, 2, 3]);
      expect(purples(plan.fires)).toEqual([]);
    });

    it("sets no purple without Potassium Firelighter", () => {
      expect(purples(fireRule(board, base, fuel).fires)).toEqual([]);
      expect(purples(fireRule(board, base, slots).fires)).toEqual([]);
    });

    it("turns green columns that add nothing purple, more Sparks pay less", () => {
      // Slots the Bottleneck, no Lithium: the other columns are green and add
      // next to no bucks, so each purple Fire's Sparks beat them.
      expect(purples(fireRule(board, potassium, slots).fires)).toEqual([
        1, 2, 3,
      ]);
    });

    describe("a purple Fire on screen stays until its Fire clearly adds more (#244)", () => {
      // One Charcoal column beside the green one: Tier 4 there adds less
      // than a purple Fire's Sparks, Tier 5 a little more, Tier 7 clearly
      // more. purple: the column as it shows; "k" is purple in `fires`.
      const column = (tier: number, fire: "o" | "k") =>
        fireRule(
          parseBoard([`40h ${tier}`, "40h ."], fires(`g${fire}-------------`)),
          potassium,
          fuel
        ).fires[1];

      it("from scratch the line falls between Tier 4 and Tier 5", () => {
        expect(column(4, "o")).toBe(FIRE.potassium);
        expect(column(5, "o")).toBe(FIRE.charcoal);
      });

      it("keeps the purple near the line, so the column does not flip back each Cycle", () => {
        expect(column(5, "k")).toBe(FIRE.potassium);
        expect(column(6, "k")).toBe(FIRE.potassium);
      });

      it("takes it away once the Charcoal clearly adds more", () => {
        expect(column(7, "k")).toBe(FIRE.charcoal);
      });

      it("never keeps it on a green column", () => {
        const wide = parseBoard(["40h 40h 40h 40h"], fires("gggk-----------"));
        expect(purples(fireRule(wide, potassium, slots).fires)).toEqual([]);
      });
    });

    it("weighs a pink column by the Knowledge rate, and leaves it pink without one", () => {
      const knowing = { ...potassium, searedKnowledgeOwned: true };
      expect(fireRule(board, knowing, slots).fires.slice(0, 4)).toEqual([
        1, 3, 3, 3,
      ]);
      // Knowledge a pink column doubles is worth far more than the Sparks.
      expect(
        fireRule(board, { ...knowing, knowledgeRate: 1 }, slots).fires.slice(
          0,
          4
        )
      ).toEqual([1, 3, 3, 3]);
      // Next to none: the Sparks win.
      expect(
        purples(
          fireRule(board, { ...knowing, knowledgeRate: 1e-9 }, slots).fires
        )
      ).toEqual([1, 2, 3]);
    });
  });

  it("a click cycles to the next owned type: green, blue, pink, orange, green", () => {
    const owned = [0, 1, 2, 3];
    expect(nextFire(1, owned)).toBe(2);
    expect(nextFire(3, owned)).toBe(0);
    expect(fireClicks(1, 0, owned)).toBe(3);
    expect(fireClicks(0, 1, owned)).toBe(1);
    expect(fireClicks(0, 1, [0, 1])).toBe(1);
    expect(fireClicks(1, 0, [0, 1])).toBe(1);
    expect(fireClicks(0, 3, [0, 1])).toBeNull();
  });

  it("with Potassium owned purple comes between pink and orange", () => {
    const owned = [0, 1, 2, 3, 4];
    expect(nextFire(3, owned)).toBe(4);
    expect(nextFire(4, owned)).toBe(0);
    expect(fireClicks(3, 0, owned)).toBe(2);
    expect(fireClicks(1, 4, owned)).toBe(3);
    expect(fireClicks(4, 1, owned)).toBe(2);
  });
});

describe("objectiveFor", () => {
  const ctx = defaultContext(40, { wind: false, comboMeter: false });

  it("the Cook Script Merges in an orange column only when it buys something: a lone pair there stays", () => {
    // Column 0 orange: merging the two 20s loses 19 % of fuel generation.
    const board = parseBoard(["20 .", "20 ."], fires("og-------------"));
    const result = plan(
      board,
      ctx,
      objectiveFor("auto", {
        board,
        model: base,
        cookTier: 10,
        fuel: 0,
      }),
      { depth: 2, width: 8 }
    );
    expect(result.kind === "plan" && result.steps).toEqual([]);
  });

  it("the Cook Script Merges the same pair in a green column, where it costs no fuel, when the fuel is there for a Cook in the freed Slot", () => {
    const board = parseBoard(["20 5", "20 6"], fires("go-------------"));
    const result = plan(
      board,
      ctx,
      objectiveFor("auto", {
        board,
        model: base,
        cookTier: 10,
        // Tier 10 costs 10*1.83^9 - 81 = 2,152: one Cook.
        fuel: 3000,
      }),
      { depth: 2, width: 8 }
    );
    expect(result.kind === "plan" && result.steps.map((s) => s.kind)).toEqual([
      "merge",
    ]);
  });

  it("Push tier ranks the highest Tier before Progress; Combo record the Combo score", () => {
    const board = parseBoard(["20 .", "20 ."], fires("og-------------"));
    const inputs = { board, model: base, cookTier: 10, fuel: 0 };
    const push = plan(board, ctx, objectiveFor("push-tier", inputs), {
      depth: 2,
      width: 8,
    });
    expect(push.kind === "plan" && push.steps.length).toBe(1);
    const combo = plan(board, ctx, objectiveFor("combo-record", inputs), {
      depth: 2,
      width: 8,
    });
    expect(combo.kind === "plan" && combo.comboScore).toBe(21);
  });

  describe("under the Fill hold no Merge is charged for the Charcoal it frees (ADR 0035)", () => {
    const windy = defaultContext(40, { wind: true, comboMeter: false });
    // Column 0 orange: either 20 Merges onto the other out of the Charcoal,
    // and onto the top one the Wind lifts the 19 beside it, a lift worth far
    // less than an hour of the Charcoal the source's Tier 20 gave.
    const board = parseBoard(["20 19 .", "20 . ."], fires("o--------------"));
    // Fuel generation of 1e8/h: a Tier of Charcoal is worth 2.4e5 Progress an
    // hour at Cook Tier 10, so the source's 19 Tiers outweigh the 2.6e5 lift.
    const model = { ...base, fuelGenBase: 1e8 };
    const merged = (held: boolean) => {
      const result = plan(
        board,
        windy,
        objectiveFor("auto", {
          board,
          model,
          cookTier: 10,
          fuel: 0,
          held,
        }),
        { depth: 2, width: 8 }
      );
      return result.kind === "plan" ? result.steps.length : 0;
    };

    it("a held Burst Merges for the lift", () => {
      expect(merged(true)).toBe(1);
    });

    it("a Burst that is not held keeps ADR 0010's charge and leaves the pair", () => {
      expect(merged(false)).toBe(0);
    });
  });

  it("extra terms join the Auto objective in Progress units", () => {
    const board = parseBoard(["20 .", "20 ."], fires("og-------------"));
    const result = plan(
      board,
      ctx,
      objectiveFor("auto", { board, model: base, cookTier: 10, fuel: 0 }, [
        (node) => node.merges * 1e9,
      ]),
      { depth: 2, width: 8 }
    );
    expect(result.kind === "plan" && result.steps.length).toBe(1);
  });
});
