import { describe, expect, it } from "bun:test";
import {
  type BuyPlan,
  type BuyPlanInput,
  createBuyPlanner,
  planBuys,
} from "./buy-plan";
import { UPGRADE, UPGRADES } from "./tables";
import { accountWith } from "./testing/kits";
import { SAMPLE } from "./testing/sample-account";

/** An account whose next Opponent has one Depth Charge. The tiles are bought
 *  as far as they go, so that only the upgrades of a test are left. */
const input = (
  levels: Parameters<typeof accountWith>[0],
  more: Partial<BuyPlanInput> = {},
  account: Parameters<typeof accountWith>[1] = {}
): BuyPlanInput => ({
  account: accountWith(
    { numbas: 17, gridExpansion: 16, bettahNumbahs: 150, ...levels },
    account
  ),
  outside: { depthCharges: 1, square146: 0, square166: 0 },
  mineCurrency: 100,
  currencyPerHour: 1,
  discount: 0,
  // Base Damage I and Mega Damage I are open, Miney Farmey I is not
  researchLevel: 14,
  ...more,
});

const planned = (from: BuyPlanInput): BuyPlan => {
  const plan = planBuys(from, { games: 40 });
  if (plan === null) {
    throw new Error("no plan");
  }
  return plan;
};

const steps = ({ buys }: BuyPlan) =>
  buys.map(({ upgrade, level, why }) => [upgrade, level, why.kind]);

describe("what a plan buys first", () => {
  // Mega Damage I (level 0) adds 5% for 11.5, Base Damage I (level 9) 10% for
  // 11.8
  it("is the most Strength for its cost", () => {
    const plan = planned(input({ baseDamage1: 9 }, { mineCurrency: 26 }));
    expect(steps(plan)).toEqual([
      [UPGRADE.baseDamage1, 10, "strength"],
      [UPGRADE.baseDamage1, 11, "strength"],
    ]);
    const [first] = plan.buys;
    expect(first!.cost).toBeCloseTo(5 * 1.1 ** 9, 6);
    expect(first!.why).toMatchObject({ gain: expect.closeTo(0.1, 6) });
    expect(plan.strength.after / plan.strength.before).toBeCloseTo(1.2, 6);
    expect(plan.left).toBeCloseTo(26 - 5 * 1.1 ** 9 - 5 * 1.1 ** 10, 6);
  });
});

describe("saving up", () => {
  // The next level of Mega Damage I costs 138.7 and is worth more for its cost
  // than Base Damage I at 87.2, which 100 could pay
  const waits = (currencyPerHour: number | null) =>
    planned(
      input(
        { baseDamage1: 30, megaDamage1: 22 },
        { currencyPerHour },
        { doubledUpgrades: [UPGRADE.megaDamage1], summereadingLevel: 210 }
      )
    );

  it("waits for a better upgrade it can pay within 7 days", () => {
    const { buys, savingFor, left } = waits(1);
    expect(buys).toEqual([]);
    expect(left).toBe(100);
    expect(savingFor).toMatchObject({
      upgrade: UPGRADE.megaDamage1,
      level: 23,
      cost: expect.closeTo(138.7, 1),
      short: expect.closeTo(38.7, 1),
      hours: expect.closeTo(38.7, 1),
      gain: expect.closeTo(10 / 320, 6),
    });
  });

  it("passes over one that takes longer", () => {
    // 38.7 short: 7 days bring 33.6 or 40.3
    expect(steps(waits(0.2))).toEqual([[UPGRADE.baseDamage1, 31, "strength"]]);
    expect(steps(waits(0.24))).toEqual([]);
  });

  it("names no time and buys nothing dearer while the rate is unknown", () => {
    const { buys, savingFor } = waits(null);
    expect(buys).toEqual([]);
    expect(savingFor).toMatchObject({
      upgrade: UPGRADE.megaDamage1,
      hours: null,
    });
  });

  it("meanwhile buys only what costs under 2% of it", () => {
    // Mega Damage I costs 605, so the limit is 12.1: Base Damage I is under it
    // up to its 10th level, at 11.8
    const plan = planned(
      input(
        { baseDamage1: 5, megaDamage1: 35 },
        { mineCurrency: 500, currencyPerHour: 10 },
        { doubledUpgrades: [UPGRADE.megaDamage1], summereadingLevel: 1000 }
      )
    );
    expect(steps(plan)).toEqual(
      [6, 7, 8, 9, 10].map((level) => [UPGRADE.baseDamage1, level, "meanwhile"])
    );
    expect(plan.buys[0]!.why).toMatchObject({ savingFor: UPGRADE.megaDamage1 });
    expect(plan.savingFor!.cost - plan.savingFor!.short).toBeCloseTo(
      plan.left,
      6
    );
  });

  it("meanwhile also buys a currency upgrade that pays back, whatever it costs", () => {
    // As above, but Miney Farmey I is open: 28.3 is over the limit of 12.1
    const { buys, savingFor } = planned(
      input(
        { baseDamage1: 5, megaDamage1: 35 },
        { mineCurrency: 500, currencyPerHour: 40, researchLevel: 17 },
        { doubledUpgrades: [UPGRADE.megaDamage1], summereadingLevel: 1000 }
      )
    );
    expect(buys[0]).toMatchObject({
      upgrade: UPGRADE.mineyFarmey1,
      cost: expect.closeTo(28.3, 1),
      why: { kind: "currency" },
    });
    expect(savingFor!.upgrade).toBe(UPGRADE.megaDamage1);
  });

  it("buys nothing that puts what it waits for out of reach", () => {
    // 605 are needed, and a week brings exactly 5 more than that
    const plan = planned(
      input(
        { baseDamage1: 5, megaDamage1: 35 },
        { mineCurrency: 442, currencyPerHour: 1 },
        { doubledUpgrades: [UPGRADE.megaDamage1], summereadingLevel: 1000 }
      )
    );
    expect(plan.buys).toEqual([]);
    expect(plan.savingFor!.upgrade).toBe(UPGRADE.megaDamage1);
  });
});

describe("a currency upgrade", () => {
  const first = (from: BuyPlanInput) =>
    createBuyPlanner(from, { games: 20 })!.next({
      account: from.account,
      mineCurrency: from.mineCurrency!,
      currencyPerHour: from.currencyPerHour,
    }).buy;

  // Miney Farmey I costs 28.3 and adds 10%: 72 in 30 days for each 1 per hour
  it("is bought when it brings back twice its cost in 30 days", () => {
    const farm = (currencyPerHour: number | null) =>
      first(input({}, { researchLevel: 17, currencyPerHour }));
    expect(farm(0.8)).toMatchObject({
      upgrade: UPGRADE.mineyFarmey1,
      level: 1,
      why: { kind: "currency", timesBack: expect.closeTo(2.03, 2) },
    });
    expect(farm(0.77)?.why.kind).toBe("strength");
    expect(farm(null)?.why.kind).not.toBe("currency");
  });

  // El' Cheapo Upgrado costs 3.9e10 and takes 1 part in 101 off the rest
  it("is also one that makes the others cheaper", () => {
    const cheapo = (mineCurrency: number) =>
      first(
        input({}, { researchLevel: 89, currencyPerHour: 0.5, mineCurrency })
      );
    expect(cheapo(1e13)).toMatchObject({
      upgrade: UPGRADE.elCheapoUpgrado,
      why: { kind: "cheaper", timesBack: expect.closeTo(2.55, 1) },
    });
    expect(cheapo(7e12)?.why.kind).not.toBe("cheaper");
  });
});

describe("the plan for the Sample Save", () => {
  const plan = planBuys(SAMPLE, { games: 200 })!;

  // The throwaway model spent the same currency at 2,000 games, and so it was
  // spent in the game (#539): 7.4 times the Strength
  it("spends it for several times the Strength", () => {
    const { before, after } = plan.strength;
    expect(after / before).toBeGreaterThan(6.5);
    expect(after / before).toBeLessThan(8.5);
    const bought = (upgrade: number) =>
      plan.buys.filter((buy) => buy.upgrade === upgrade).length;
    expect(bought(UPGRADE.gridExpansion)).toBe(2);
    expect(bought(UPGRADE.goldenTiles)).toBe(2);
    expect(bought(UPGRADE.bigHitCombos)).toBeGreaterThan(8);
  });

  it("pays each buy from the currency there is, one level at a time", () => {
    const levels = [...SAMPLE.account.upgradeLevels];
    let left = SAMPLE.mineCurrency!;
    for (const { upgrade, level, cost } of plan.buys) {
      left -= cost;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(level).toBe(levels[upgrade]! + 1);
      expect(level).toBeLessThanOrEqual(UPGRADES[upgrade]!.cap ?? Infinity);
      levels[upgrade] = level;
    }
    expect(plan.left).toBeCloseTo(left, 3);
    expect(plan.savingFor!.short).toBeCloseTo(plan.savingFor!.cost - left, 3);
  });

  it("is the same for the same account", () => {
    const less = { ...SAMPLE, mineCurrency: 100_000 };
    expect(planBuys(less, { games: 200 })).toEqual(
      planBuys(less, { games: 200 })
    );
  });
});

// Few tiles and few games: `planner.perf.test.ts` compares the two on the Sample
// Save, at the plan's own number of games
describe("the short search", () => {
  it("buys the same as the full one for a small account", () => {
    const small: BuyPlanInput = {
      account: accountWith({
        baseDamage1: 25,
        numbas: 3,
        gridExpansion: 1,
        bettahNumbahs: 10,
        megaDamage1: 15,
        baseDamage2: 5,
        goldenTiles: 1,
        bigHitCombos: 2,
        boomBlocker: 1,
      }),
      outside: { depthCharges: 2, square146: 0, square166: 0 },
      mineCurrency: 1000,
      currencyPerHour: null,
      discount: 0,
      researchLevel: 28,
    };
    const [short, full] = (["short", "full"] as const).map((search) => {
      const { buys, savingFor } = planBuys(small, { games: 200, search })!;
      return [...buys, savingFor!].map(({ upgrade, level }) => [
        upgrade,
        level,
      ]);
    });
    expect(short).toEqual(full!);
    const bought = new Set(short!.map(([upgrade]) => upgrade));
    expect(bought).toContain(UPGRADE.gridExpansion);
    expect(bought).toContain(UPGRADE.extraLives);
    expect(bought).toContain(UPGRADE.bettahNumbahs);
  });
});

describe("what a plan never does", () => {
  it("buys Flags, whatever it could pay", () => {
    // The first Flag would be 87M
    const rich = input(
      { classicFlags: 0 },
      { researchLevel: 68, mineCurrency: 2e8 }
    );
    const plan = planBuys(rich, { games: 5 })!;
    expect(plan.buys.length).toBeGreaterThan(50);
    const named = [...plan.buys, plan.savingFor].map((buy) => buy?.upgrade);
    expect(named).not.toContain(UPGRADE.classicFlags);
  });

  it("names an upgrade that the Research level does not open", () => {
    const plan = planned(input({}, { researchLevel: 1 }));
    expect(new Set(plan.buys.map(({ upgrade }) => upgrade))).toEqual(
      new Set([UPGRADE.baseDamage1])
    );
  });

  it("plans on a number that is not known", () => {
    const { outside, account } = SAMPLE;
    const unknown: Partial<BuyPlanInput>[] = [
      { mineCurrency: null },
      { discount: null },
      { researchLevel: null },
      { outside: { ...outside, depthCharges: null } },
      { account: { ...account, doubledUpgrades: null } },
      { account: { ...account, summereadingLevel: null } },
      {
        account: {
          ...account,
          upgradeLevels: account.upgradeLevels.with(
            UPGRADE.gridExpansion,
            null
          ),
        },
      },
    ];
    for (const more of unknown) {
      expect(planBuys({ ...SAMPLE, ...more })).toBeNull();
    }
  });
});
