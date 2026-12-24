import { describe, expect, it } from "bun:test";
import type { BuyPlanInput } from "./buy-plan";
import { rankMineheadDoublers } from "./doubler-ranking";
import { UPGRADE, UPGRADES } from "./tables";
import { accountWith } from "./testing/kits";
import { SAMPLE } from "./testing/sample-account";

const FAST = { games: 40 };

const input = (
  levels: Parameters<typeof accountWith>[0],
  more: Partial<BuyPlanInput> = {},
  account: Parameters<typeof accountWith>[1] = {}
): BuyPlanInput => ({
  account: accountWith({ numbas: 9, gridExpansion: 5, ...levels }, account),
  outside: { depthCharges: 1, square146: 0, square166: 0 },
  mineCurrency: 0,
  currencyPerHour: null,
  discount: 0,
  researchLevel: 20,
  ...more,
});

const ranked = (from: BuyPlanInput) => rankMineheadDoublers(from, FAST)!.places;
const names = (from: BuyPlanInput) => ranked(from).map((it) => it.upgrade);

describe("where the next Minehead Doublers gain most", () => {
  it("is by how much more Strength each gives", () => {
    const places = ranked(input({ baseDamage1: 40, megaDamage1: 30 }));
    expect(places.map(({ upgrade }) => upgrade)).toEqual([
      UPGRADE.baseDamage1,
      UPGRADE.megaDamage1,
    ]);
    // Base damage 41 becomes 81, and 250% becomes 400%
    expect(places[0]!.gain).toBeCloseTo(40 / 41);
    expect(places[1]!.gain).toBeCloseTo(0.6);
  });

  it("scores the rest again with the best one placed", () => {
    // Both add to the same sum: 1 + 40 + 60, then 1 + 40 + 120
    const places = ranked(input({ baseDamage1: 40, baseDamage2: 20 }));
    expect(places[0]!.upgrade).toBe(UPGRADE.baseDamage2);
    expect(places[0]!.gain).toBeCloseTo(60 / 101);
    expect(places[1]!.gain).toBeCloseTo(40 / 161);
  });

  it("names five at most, none that takes no Doubler, holds one or has no level", () => {
    const places = names({
      ...SAMPLE,
      account: { ...SAMPLE.account, doubledUpgrades: [UPGRADE.megaDamage1] },
    });
    expect(places).toHaveLength(5);
    expect(new Set(places).size).toBe(5);
    for (const upgrade of places) {
      expect(UPGRADES[upgrade]!.takesDoubler).toBe(true);
      expect(SAMPLE.account.upgradeLevels[upgrade]).toBeGreaterThan(0);
      expect(upgrade).not.toBe(UPGRADE.megaDamage1);
    }
  });

  it("scores one that brings Mine Currency by the Strength 30 days of it buy", () => {
    const farm = input(
      { baseDamage1: 10, mineyFarmey1: 100 },
      { currencyPerHour: 50 }
    );
    const { places, currencyRanked } = rankMineheadDoublers(farm, FAST)!;
    expect(currencyRanked).toBe(true);
    const farmey = places.find((it) => it.upgrade === UPGRADE.mineyFarmey1)!;
    expect(farmey.by).toBe("currency");
    expect(farmey.gain).toBeGreaterThan(0);
    expect(places.find((it) => it.upgrade === UPGRADE.baseDamage1)!.by).toBe(
      "strength"
    );
  });

  it("leaves those out while the Mine Currency per hour is not known", () => {
    const farm = input({ baseDamage1: 10, mineyFarmey1: 100 });
    expect(names(farm)).toEqual([UPGRADE.baseDamage1]);
    expect(rankMineheadDoublers(farm, FAST)!.currencyRanked).toBe(false);
  });

  it("is unknown when the Save does not say which upgrades are doubled", () => {
    expect(
      rankMineheadDoublers(input({}, {}, { doubledUpgrades: null }), FAST)
    ).toBeNull();
    expect(
      rankMineheadDoublers(input({}, { discount: null }), FAST)
    ).toBeNull();
  });
});
