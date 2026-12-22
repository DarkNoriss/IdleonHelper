// The Doubler ranking (ADR 0053, #383) on the Sample Save, edited where a
// rule needs it. The scores are ln units: ln(1.76) = 0.565.
import { describe, expect, it } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import { upgradeQTY } from "@/parsers/sushi-station-formulas";
import type { SushiStationData } from "@/types/sushi-station";
import sampleSave from "../../../docs/game-data/sample-save.json";
import type { CycleSummary } from "./cycle-summary";
import {
  DOUBLER_UPGRADES,
  type DoublerRanking,
  rankDoublers,
} from "./doublers";
import { mustHaveRows } from "./next-steps";
import { candidateFor, positionOf, shopFromSave } from "./upgrades";

const saved = parseSushiStation(sampleSave)!;

/** The Sample Save with some upgrade levels (by id) and Doublers placed. */
const sample = (
  levels: Record<number, number> = {},
  doubledUpgrades: number[] = []
): SushiStationData => {
  const upgradeLevels = [...saved.upgradeLevels];
  for (const [id, level] of Object.entries(levels)) {
    upgradeLevels[Number(id)] = level;
  }
  return { ...saved, upgradeLevels, doubledUpgrades };
};

const ranked = rankDoublers({ station: saved });
/** Every row that is worth one, placed until none is left. */
const all = (station: SushiStationData) =>
  rankDoublers({ station, places: DOUBLER_UPGRADES.length });
const rowOf = (ranking: DoublerRanking, id: number) =>
  ranking.rows.find((r) => r.id === id);
const noGainOf = (ranking: DoublerRanking, id: number) =>
  ranking.noGain.find((r) => r.id === id)?.reason;

describe("the Doubler ranking on the Sample Save", () => {
  it("is ADR 0053's order, No Tax on Tips a locked row that takes no place", () => {
    expect(ranked.rows.map((r) => [r.place, r.name])).toEqual([
      [1, "Wholesale Pricing"],
      [2, "Fastburn Fuel V"],
      [3, "Hourly Wage Meter"],
      [null, "No Tax on Tips"],
      [4, "Customer Surcharge III"],
      [5, "Sasaphrax Saffron"],
    ]);
    expect(rowOf(ranked, 40)?.research).toBe(70);
    expect(ranked.creations).toBe("cooks");
  });

  it("scores Wholesale Pricing as what the same bucks buy: ln of its divisor's rise", () => {
    // Lv 315: 1 + 3.15 to 1 + 6.30.
    expect(rowOf(ranked, 36)?.gain).toBeCloseTo(Math.log(7.3 / 4.15), 9);
    expect(rowOf(ranked, 36)?.reason).toBe(
      "Upgrades cost 43% less: the same bucks buy 1.76x as much (bucks/h itself does not change)"
    );
  });

  it("says each gain in the player's terms", () => {
    expect(rowOf(ranked, 41)?.reason).toBe("+53% bucks/h");
    expect(rowOf(ranked, 12)?.reason).toBe(
      "+71% Cycles an hour: the fill waits less on fuel"
    );
  });

  it("scores a row at the level 15 minutes of bucks a level reach", () => {
    const saffron = rowOf(ranked, 22)!;
    expect(saffron.level).toBe(1);
    expect(saffron.scoredAt).toBeGreaterThan(1);
    expect(saffron.reason).toBe(
      `a Saffron use pays ${1 + 2 * saffron.scoredAt} h of bucks, not ${1 + saffron.scoredAt} h`
    );
  });

  it("names Quickpay Fee and the held fuel cap as worth nothing", () => {
    expect(noGainOf(ranked, 35)).toBe("the game never reads its quantity");
    for (const id of [1, 2, 3, 4, 5]) {
      expect(noGainOf(ranked, id)).toBe(
        "the shop buys the cap for seconds of bucks"
      );
    }
    expect(noGainOf(ranked, 20)).toBe(
      "its fuel is not counted: it comes only with a Shaker use"
    );
  });

  it("ranks as many places as Doublers are available, 5 at least", () => {
    const places = (doublersOwned: number) =>
      rankDoublers({ station: { ...saved, doublersOwned } }).rows.filter(
        (r) => r.place !== null
      ).length;
    expect(places(1)).toBe(5);
    expect(places(7)).toBe(7);
  });

  it("does not read the settings: the limited mode ranks the same", () => {
    expect(
      rankDoublers({ station: { ...saved, cookRateBudget: 120 } })
    ).toEqual(ranked);
  });
});

describe("the ranking with Doublers placed", () => {
  it("ranks no doubled row again and scores the rest with it doubled", () => {
    const after = all(sample({}, [41]));
    expect(rowOf(after, 41)).toBeUndefined();
    expect(noGainOf(after, 41)).toBeUndefined();
    // Sushi Tier Vision shares a sum with the doubled Hourly Wage Meter.
    const vision = rowOf(after, 43)!;
    const q41 = 2 * upgradeQTY(41, saved.upgradeLevels, []);
    const q43 = upgradeQTY(
      43,
      sample({ 43: vision.scoredAt }).upgradeLevels,
      []
    );
    expect(vision.gain).toBeCloseTo(
      Math.log((100 + q41 + 2 * q43) / (100 + q41 + q43)),
      9
    );
  });

  it("goes on from the first placement as the ranking said", () => {
    const next = rankDoublers({ station: sample({}, [36]) });
    expect(next.rows.map((r) => r.name).slice(0, 3)).toEqual(
      ranked.rows.map((r) => r.name).slice(1, 4)
    );
  });

  it("is empty when every Upgrade that takes one has one", () => {
    const full = rankDoublers({ station: sample({}, [...DOUBLER_UPGRADES]) });
    expect(full.rows).toEqual([]);
    expect(full.noGain).toEqual([]);
  });
});

describe("the ranking's Shaker rows", () => {
  const free = (id21: number) => all(sample({ 21: id21, 22: 20 }));

  it("cuts the free-use chance at 60 %", () => {
    // Knowledge gives 17.425 %: 30 + 17.425 = 47.4 %, doubled 77.4 % but cut.
    expect(rowOf(free(30), 21)?.reason).toBe(
      "free Shaker use 47.4% to 60.0% (60% is the most)"
    );
    expect(noGainOf(free(50), 21)).toBe(
      "free Shaker use is at its 60% already"
    );
  });

  it("shows the unseen tier-up payout beside Sasaphrax Saffron and scores it 0", () => {
    const row = rowOf(all(sample({ 21: 50, 22: 20 })), 22)!;
    expect(row.scoredAt).toBeGreaterThanOrEqual(20);
    expect(row.note).toContain("never seen live, not counted here");
    // Free uses at 60 %: 2.5 a day, each 1 + Q hours of bucks. Nothing else.
    const day = (hours: number) => 1 + (2.5 * hours) / 24;
    const l = row.scoredAt;
    expect(row.parts.map((p) => p.label)).toEqual(["Saffron"]);
    expect(row.gain).toBeCloseTo(Math.log(day(1 + 2 * l) / day(1 + l)), 9);
    expect(rowOf(ranked, 22)?.note).toBeUndefined();
  });

  it("no Saffron Shaker: Sasaphrax Saffron is worth nothing", () => {
    expect(noGainOf(all(sample({ 19: 0 })), 22)).toBe(
      "the Saffron Shaker is not owned"
    );
  });
});

describe("the ranking's Progress and Knowledge", () => {
  it("without the Wind counts the Progress of Cooks", () => {
    const row = rowOf(all(sample({ 29: 0 })), 12);
    expect(row?.reason).toMatch(/^\+\d+% Progress\/h from Cooks$/);
  });

  it("with a day of Cycle summaries counts their Creations' Knowledge", () => {
    const now = 30 * 3_600_000;
    const summary = {
      start: 0,
      end: now,
      result: "done",
      progressBefore: 0,
      progressAfter: 24e18,
      bottleneck: "fuel",
      creations: Array.from({ length: 30 }, (_, i) => ({
        tier: 30 + i,
        count: 5000,
      })),
      cooks: 60,
    } as unknown as CycleSummary;
    const station = sample({ 13: 1, 37: 100 });
    const cycles = { now, summaries: [summary] };
    const places = DOUBLER_UPGRADES.length;
    const withDay = rankDoublers({ station, cycles, places });
    expect(withDay.creations).toBe("cycle summaries");
    const row = rowOf(withDay, 37)!;
    expect(row.reason).toContain("Knowledge EXP a Creation: after 7 days");
    // Doubled EXP is a fixed lead of under two levels a Tier, not 7 days' rate.
    expect(row.gain).toBeGreaterThan(0.01);
    expect(row.gain).toBeLessThan(0.5);
  });
});

describe("a doubled Upgrade's name", () => {
  // The buy step and "next upgrade" both print the pick's name.
  it('has "(doubled)" after it in a shop pick and the Must-have list, once doubled', () => {
    const pick = (doubled: number[]) =>
      candidateFor(shopFromSave(sample({}, doubled)), positionOf(36))!.name;
    expect(pick([])).toBe("Wholesale Pricing");
    expect(pick([36])).toBe("Wholesale Pricing (doubled)");
    const vision = (doubled: number[]) =>
      mustHaveRows(sample({}, doubled)).find((r) => r.id === 43)!.name;
    expect(vision([])).toBe("Sushi Tier Vision");
    expect(vision([43])).toBe("Sushi Tier Vision (doubled)");
  });
});
