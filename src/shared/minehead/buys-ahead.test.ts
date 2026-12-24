import { describe, expect, it } from "bun:test";
import { type BuyPlanInput, createBuyPlanner, planBuys } from "./buy-plan";
import { afterBuys, buyAhead } from "./buys-ahead";
import { UPGRADE } from "./tables";
import { accountWith } from "./testing/kits";

const FAST = { games: 20 };

/** Only the three upgrades that a Research level of 14 opens beside the tiles,
 *  which are bought as far as they go. */
const input = (more: Partial<BuyPlanInput> = {}): BuyPlanInput => ({
  account: accountWith({
    numbas: 17,
    gridExpansion: 16,
    bettahNumbahs: 150,
    baseDamage1: 40,
    megaDamage1: 30,
  }),
  outside: { depthCharges: 1, square146: 0, square166: 0 },
  mineCurrency: 0,
  currencyPerHour: null,
  discount: 0,
  researchLevel: 14,
  ...more,
});

const ahead = (
  from: BuyPlanInput,
  until: Parameters<typeof buyAhead>[2] = { buys: 8 }
) => {
  const planner = createBuyPlanner(from, FAST)!;
  return buyAhead(planner, planner.start, until);
};

describe("what comes after the buys of today", () => {
  it("is so many levels, one after another, each paid in full", () => {
    const { buys } = ahead(input());
    expect(buys).toHaveLength(8);
    const levels = new Map<number, number>();
    for (const { upgrade, level, cost } of buys) {
      expect(cost).toBeGreaterThan(0);
      const before =
        levels.get(upgrade) ?? input().account.upgradeLevels[upgrade]!;
      expect(level).toBe(before + 1);
      levels.set(upgrade, level);
    }
  });

  it("has no times while the Mine Currency per hour is not known", () => {
    for (const { hours } of ahead(input()).buys) {
      expect(hours).toBeNull();
    }
  });

  it("starts with what the plan saves up for, when it can be paid", () => {
    const from = input({ mineCurrency: 10, currencyPerHour: 100 });
    const { savingFor } = planBuys(from, FAST)!;
    const { buys } = ahead(from);
    expect(savingFor!.hours!).toBeLessThan(24);
    expect(buys[0]).toMatchObject({
      upgrade: savingFor!.upgrade,
      level: savingFor!.level,
    });
    expect(buys[0]!.hours!).toBeCloseTo(savingFor!.hours!);
    const times = buys.map(({ hours }) => hours!);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.at(-1)!).toBeGreaterThan(times[0]!);
  });

  it("ends when nothing is left to buy, or no Mine Currency comes", () => {
    const none = { researchLevel: 0 };
    expect(ahead(input(none)).buys).toEqual([]);
    expect(ahead(input({ ...none, currencyPerHour: 5 })).buys).toEqual([]);
    expect(ahead(input({ currencyPerHour: 0 })).buys).toEqual([]);
  });

  it("stops at a time, with what was not spent yet", () => {
    const from = input({ currencyPerHour: 1 });
    const { buys, purse } = ahead(from, { hours: 720 });
    expect(buys.length).toBeGreaterThan(1);
    expect(buys.at(-1)!.hours!).toBeLessThanOrEqual(720);
    const spent = buys.reduce((sum, { cost }) => sum + cost, 0);
    expect(spent + purse.mineCurrency).toBeCloseTo(720);
  });
});

it("buys nothing for a time that needs a Mine Currency per hour nobody knows", () => {
  expect(ahead(input(), { hours: 720 }).buys).toEqual([]);
});

describe("the account after a plan's buys", () => {
  it("has their levels, what is left and the new Mine Currency per hour", () => {
    // Miney Farmey I needs Research level 17
    const from = input({
      mineCurrency: 5000,
      currencyPerHour: 1000,
      researchLevel: 17,
    });
    const plan = planBuys(from, FAST)!;
    const after = afterBuys(from, plan);
    const bought = (upgrade: number) =>
      plan.buys.filter((buy) => buy.upgrade === upgrade).length;
    const farmed = bought(UPGRADE.mineyFarmey1);
    expect(farmed).toBeGreaterThan(0);
    expect(after.account.upgradeLevels[UPGRADE.mineyFarmey1]).toBe(farmed);
    expect(after.account.upgradeLevels[UPGRADE.baseDamage1]).toBe(
      40 + bought(UPGRADE.baseDamage1)
    );
    expect(after.mineCurrency).toBe(plan.left);
    // 10% more a level
    expect(after.currencyPerHour!).toBeCloseTo(1000 * (1 + farmed / 10));
    expect(planBuys(after, FAST)!.buys).toEqual([]);
  });
});
