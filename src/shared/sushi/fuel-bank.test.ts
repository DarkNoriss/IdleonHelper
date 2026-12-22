import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import type { SushiStationData } from "@/types/sushi-station";
import sampleSave from "../../../docs/game-data/sample-save.json";
import type { CycleSummary } from "./cycle-summary";
import {
  DEFAULT_HELD_CYCLE,
  fuelCapTerm,
  heldCycleOf,
  heldCycleSeconds,
} from "./fuel-bank";
import { type CycleHistory, saveBoard } from "./knowledge-rate";
import {
  autoCookTier,
  COOK_RATE_BUDGET,
  FIRE,
  fuelCost,
  stationModelFromSave,
  windPaceOf,
} from "./optimizer";
import { upgradeTerms } from "./upgrade-terms";
import {
  applyPick,
  candidateFor,
  decideUpgrade,
  positionOf,
  type Shop,
  shopFromSave,
} from "./upgrades";

/** Fuel Capacity V and Fastburn Fuel V. */
const CAP_V = 5;
const FASTBURN_V = 12;
const FASTBURN_ROWS = [8, 9, 10, 11, 12];
const WIND = 29;

/**
 * Soak 12's station on the Sample Save (ADR 0052): its Fuel Capacity levels
 * (V at Lv 4), a full Board of Cook-tier sushi over orange Fires but for four
 * green columns, and a Fastburn level that makes about 4.0e9 fuel a second.
 */
const soak12 = (levels: Record<number, number> = {}): SushiStationData => {
  const station = parseSushiStation(sampleSave)!;
  const upgradeLevels = [...station.upgradeLevels];
  const own: Record<number, number> = {
    1: 977,
    2: 746,
    3: 525,
    4: 328,
    [CAP_V]: 4,
    6: 36,
    8: 835,
    9: 728,
    10: 521,
    11: 360,
    [FASTBURN_V]: 305,
    39: 1,
    ...levels,
  };
  for (const [id, level] of Object.entries(own)) {
    upgradeLevels[Number(id)] = level;
  }
  const sushi = structuredClone(station.rawSushiData) as number[][];
  sushi[1]!.forEach((plate, i) => {
    if (plate >= 0 && sushi[0]![i]! < 0) {
      sushi[0]![i] = 33;
    }
  });
  sushi[3] = sushi[3]!.map((f, column) =>
    f < 0 ? f : column < 4 ? FIRE.barium : FIRE.charcoal
  );
  sushi[4]![4] = 33; // the fuel bar on Tier 34
  return {
    ...station,
    upgradeLevels,
    rawSushiData: sushi,
    cookRateBudget: null,
  };
};

const capOf = (station: SushiStationData, levels: readonly number[]): number =>
  stationModelFromSave({ ...station, upgradeLevels: [...levels] }).fuelCap;

/** The levels with one row a level up. */
const up = (levels: readonly number[], id: number, by = 1): number[] => {
  const next = [...levels];
  next[id] = (next[id] ?? 0) + by;
  return next;
};

/** A held Cycle's summary: `seconds` long, of which `fill` waited on fuel. */
const held = (
  end: number,
  cooks: number,
  seconds: number,
  fill: number | null | undefined,
  more: Partial<CycleSummary> = {}
): CycleSummary => ({
  ...({} as CycleSummary),
  start: end - seconds * 1000,
  end,
  result: "done",
  cooks,
  consolidation: { merges: 0, limitBefore: 57, limitAfter: 57 },
  ...(fill === undefined
    ? {}
    : { fillWaitMs: fill === null ? null : fill * 1000 }),
  ...more,
});

const historyOf = (...summaries: CycleSummary[]): CycleHistory => ({
  now: 1e12,
  summaries,
});

describe("the seconds of a held Cycle (ADR 0052)", () => {
  const soak = { cost: 4.58e9, genPerSecond: 4.0e9 };

  it("soak 12: the 44.8B cap leaves a fill of 57 s, 60 Cooks past the bank", () => {
    const s = heldCycleSeconds(DEFAULT_HELD_CYCLE, { ...soak, cap: 4.475e10 });
    expect(s).toBeCloseTo(110 + (60 * 4.58e9 - 4.475e10) / 4.0e9, 9);
  });

  it("a cap over the need leaves the Cycle's other seconds alone", () => {
    expect(heldCycleSeconds(DEFAULT_HELD_CYCLE, { ...soak, cap: 3e11 })).toBe(
      110
    );
  });

  it("the bank is no more than the other seconds generate", () => {
    const slow = { cost: 4.58e9, genPerSecond: 1e9 };
    // 110 s at 1e9 bank 1.1e11, whatever the cap past it.
    expect(heldCycleSeconds(DEFAULT_HELD_CYCLE, { ...slow, cap: 1.1e11 })).toBe(
      heldCycleSeconds(DEFAULT_HELD_CYCLE, { ...slow, cap: 9e11 })
    );
  });
});

describe("the held Cycle of the recent summaries", () => {
  it("60 Cooks and 110 s with no history, or under three held Cycles", () => {
    expect(heldCycleOf()).toEqual(DEFAULT_HELD_CYCLE);
    expect(
      heldCycleOf(historyOf(held(1e6, 70, 150, 40), held(2e6, 70, 150, 40)))
    ).toEqual(DEFAULT_HELD_CYCLE);
  });

  it("the medians, the fill's wait taken off: one long shop visit does not move them", () => {
    expect(
      heldCycleOf(
        historyOf(
          held(1e6, 62, 150, 45),
          held(2e6, 64, 240, 40),
          held(3e6, 66, 154, 46)
        )
      )
    ).toEqual({ cooks: 64, otherSeconds: 108 });
  });

  it("counts no Cycle that failed, played no held Burst, did not stay for fuel or predates the field", () => {
    expect(
      heldCycleOf(
        historyOf(
          held(1e6, 9, 10, 0, { result: "failed" }),
          held(2e6, 9, 10, 0, { consolidation: null }),
          held(3e6, 9, 10, null),
          held(4e6, 9, 10, undefined)
        )
      )
    ).toEqual(DEFAULT_HELD_CYCLE);
  });
});

describe("Fuel cap: what a bigger cap is worth in the shop (ADR 0052)", () => {
  const station = soak12();
  const levels = station.upgradeLevels;
  const model = stationModelFromSave(station);
  const board = saveBoard(station);
  const need = DEFAULT_HELD_CYCLE.cooks * fuelCost(34);

  it("the station is soak 12's: about 4.4e10 cap, 4.0e9 fuel a second, Cook tier 34", () => {
    expect(model.fuelCap / 4.475e10).toBeCloseTo(1, 1);
    expect(windPaceOf(model, board, 34)!.fuelGen / 3600 / 4.0e9).toBeCloseTo(
      1,
      1
    );
    expect(autoCookTier(model, board, 34).tier).toBe(34);
  });

  it("a level of Fuel Capacity V is worth the seconds of fill it saves", () => {
    const after = up(levels, CAP_V);
    const g = windPaceOf(model, board, 34)!.fuelGen / 3600;
    const seconds = (cap: number) => 110 + (need - cap) / g;
    expect(fuelCapTerm(station).gain(levels, after)).toBeCloseTo(
      Math.log(seconds(model.fuelCap) / seconds(capOf(station, after))),
      12
    );
  });

  it("counts a doubled Fuel Capacity V twice, in the cap and in what a level adds (#384)", () => {
    const doubled = { ...station, doubledUpgrades: [CAP_V] };
    const doubledModel = stationModelFromSave(doubled);
    expect(doubledModel.fuelCap).toBeGreaterThan(model.fuelCap);
    const after = up(levels, CAP_V);
    const g = windPaceOf(doubledModel, board, 34)!.fuelGen / 3600;
    const seconds = (cap: number) => 110 + (need - cap) / g;
    expect(fuelCapTerm(doubled).gain(levels, after)).toBeCloseTo(
      Math.log(seconds(doubledModel.fuelCap) / seconds(capOf(doubled, after))),
      12
    );
  });

  it("the shop buys Fuel Capacity V before any Fastburn row, and stops buying cap once the bank covers 60 Cooks", () => {
    const options = { extraTerms: upgradeTerms(station) };
    let shop: Shop = {
      ...shopFromSave(station),
      gate: { level: 68 },
      bucks: 2.4e36,
    };
    let fastburnAtCap: number | null = null;
    let capBuys = 0;
    let reason = "";
    for (;;) {
      const d = decideUpgrade(shop, options);
      if (d.kind !== "buy") {
        break;
      }
      if (d.pick.id === CAP_V && capBuys++ === 0) {
        reason = d.reason;
      }
      if (FASTBURN_ROWS.includes(d.pick.id)) {
        fastburnAtCap ??= capOf(station, shop.levels);
      }
      shop = applyPick(shop, d.pick);
    }
    expect(reason).toMatch(
      /^Fuel Capacity V Lv 5: best gain per cost, .*Fuel cap 0\.\d+%/
    );
    // About 140 levels, as ADR 0052 priced them.
    expect(capBuys).toBeGreaterThan(120);
    expect(capBuys).toBeLessThan(160);
    const cap = capOf(station, shop.levels);
    expect(cap / need).toBeGreaterThan(0.99);
    expect(cap / need).toBeLessThan(1.05);
    // Any Fastburn level came after most of the cap was there.
    expect(fastburnAtCap ?? cap).toBeGreaterThan(5 * model.fuelCap);
  }, 60_000);

  it("a Fastburn level gains no Fuel cap: only the cap is compared", () => {
    for (const id of FASTBURN_ROWS) {
      const pick = candidateFor(
        { ...shopFromSave(station), gate: { level: 68 } },
        positionOf(id),
        undefined,
        upgradeTerms(station)
      )!;
      expect(pick.parts.map((p) => p.label)).not.toContain("Fuel cap");
    }
  });

  it("0 once the bank covers the need, without the Wind and in the limited mode", () => {
    const covered = up(levels, CAP_V, 200);
    expect(capOf(station, covered)).toBeGreaterThan(need);
    expect(fuelCapTerm(station).gain(covered, up(covered, CAP_V))).toBe(0);

    const noWind = soak12({ [WIND]: 0 });
    expect(
      fuelCapTerm(noWind).gain(
        noWind.upgradeLevels,
        up(noWind.upgradeLevels, CAP_V)
      )
    ).toBe(0);

    const limited = { ...station, cookRateBudget: COOK_RATE_BUDGET };
    expect(fuelCapTerm(limited).gain(levels, up(levels, CAP_V))).toBe(0);
  });

  it("counts the Cooks and seconds of the recent held Cycles", () => {
    const history = historyOf(
      held(1e6, 90, 200, 80),
      held(2e6, 90, 200, 80),
      held(3e6, 90, 200, 80)
    );
    // Capped where 60 Cooks are paid for, 90 are not.
    let at = [...levels];
    while (capOf(station, at) < need) {
      at = up(at, CAP_V);
    }
    expect(fuelCapTerm(station).gain(at, up(at, CAP_V))).toBe(0);
    expect(
      fuelCapTerm(station, history).gain(at, up(at, CAP_V))
    ).toBeGreaterThan(0);
  });
});
