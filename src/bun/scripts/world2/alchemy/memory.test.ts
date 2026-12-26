import { expect, test } from "bun:test";
import { createAlchemyMemory } from "./memory";
import { alchemySave } from "./testing/alchemy-save";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const UNDEVELOPED_COSTS = 111;

const save = alchemySave({
  levels: { 0: 300, [UNDEVELOPED_COSTS]: 10 },
  left: 20,
  particles: 1000,
  liquids: [50, 60, 70, 80],
  tags: 3,
  builtAt: NOW,
});

test("what was read and spent wins until a Save 5 minutes younger", () => {
  const memory = createAlchemyMemory();
  memory.sends(0, NOW);
  memory.sawLevel(0, 305, NOW);
  memory.sawUpgradesLeft(15, NOW);
  memory.spent(
    {
      particles: 400,
      liquids: [
        { liquid: 0, amount: 30 },
        { liquid: 0, amount: 30 },
      ],
    },
    NOW
  );
  const at = (builtAt: number) => {
    const alchemy = memory.account(save, builtAt)!;
    return {
      level: alchemy.bubbleLevels[0]![0],
      left: alchemy.particleUpgradesLeft,
      particles: alchemy.particles,
      liquids: alchemy.liquids.map((one) =>
        one === null || one === "locked" ? one : one.amount
      ),
      tags: alchemy.discounts.tags,
    };
  };
  const since = {
    level: 305,
    left: 15,
    particles: 600,
    // Never below nothing.
    liquids: [0, 60, 70, 80],
    tags: 0,
  };
  expect(at(NOW - MINUTE)).toEqual(since);
  expect(at(NOW + 4 * MINUTE)).toEqual(since);
  expect(at(NOW + 5 * MINUTE)).toEqual({
    level: 300,
    left: 20,
    particles: 1000,
    liquids: [50, 60, 70, 80],
    tags: 3,
  });
});

test("the material and the tags are kept until a Save shows them", () => {
  const memory = createAlchemyMemory();
  const held = alchemySave({
    levels: { 0: 300 },
    tags: 3,
    tagsBought: 4,
    storage: { Copper: 100, Iron: 50 },
    builtAt: NOW,
  });
  const at = (builtAt: number) => {
    const { discounts, storage, tagsBoughtToday } = memory.account(
      held,
      builtAt
    )!;
    return [
      discounts.tags,
      tagsBoughtToday,
      storage!.Copper,
      storage!.Iron,
      storage!.Oak,
    ];
  };
  memory.sawTags({ held: 8, boughtToday: 9 }, NOW);
  expect(at(NOW)).toEqual([8, 9, 100, 50, undefined]);
  memory.sends(0, NOW);
  for (const [item, amount] of [
    ["Copper", 30],
    ["Iron", 60],
    ["Oak", 5],
  ] as const) {
    memory.spent(
      { particles: 0, liquids: [], material: { item, amount } },
      NOW
    );
  }
  expect(at(NOW)).toEqual([0, 9, 70, 0, undefined]);
  expect(at(NOW + 5 * MINUTE)).toEqual([3, 4, 100, 50, undefined]);
});

test("who works where and what the fourth tab did, until a Save shows it", () => {
  const memory = createAlchemyMemory();
  const held = alchemySave({
    levels: { 0: 1 },
    posts: ["none", { at: "liquid", liquid: 1 }, "none"],
    sigils: [{ tier: 0, charge: 100 }],
    builtAt: NOW,
  });
  const at = (builtAt: number): unknown[] => {
    const { workers, sigils } = memory.account(held, builtAt)!;
    return [workers.map(({ post }) => post), sigils[0]!.tier];
  };
  const saved = [["none", { at: "liquid", liquid: 1 }, "none"], 0];
  expect(at(NOW)).toEqual(saved);
  expect(memory.sigilsCharge(NOW)).toBeNull();
  memory.sawPost(0, { at: "sigil", sigil: 3 }, NOW);
  // The list does not tell where this one works.
  memory.sawPost(1, null, NOW);
  memory.raisedSigils(NOW);
  memory.sawSigilsCharge(false, NOW);
  expect(at(NOW)).toEqual([[{ at: "sigil", sigil: 3 }, null, "none"], 1]);
  expect(memory.sigilsCharge(NOW)).toBe(false);
  expect(memory.areSigilsRaised(NOW)).toBe(true);
  expect(at(NOW + 5 * MINUTE)).toEqual(saved);
  expect(memory.sigilsCharge(NOW + 5 * MINUTE)).toBeNull();
  expect(memory.areSigilsRaised(NOW + 5 * MINUTE)).toBe(false);
  memory.forgetGame(NOW);
  expect(at(NOW)).toEqual(saved);
});

test("a level that was read counts in what the Bubble does to others", () => {
  const memory = createAlchemyMemory();
  const before = memory.account(save, NOW)!.discounts.undevelopedCosts;
  memory.sawLevel(UNDEVELOPED_COSTS, 200, NOW);
  const after = memory.account(save, NOW)!.discounts.undevelopedCosts;
  expect(after.least).toBeGreaterThan(before.least);
});

test("upgrades that were sent and not read: the level is not known", () => {
  const memory = createAlchemyMemory();
  memory.sawLevel(0, 305, NOW);
  memory.sends(0, NOW);
  expect(memory.account(save, NOW)!.bubbleLevels[0]![0]).toBe(300);
});

test("a Game restart drops it all, and asks for a Save from after it", () => {
  const published: unknown[] = [];
  const memory = createAlchemyMemory(
    { upgradesLeft: (seen) => published.push(seen), pricesOff: () => {} },
    NOW - MINUTE
  );
  expect(memory.tooOldFor(NOW - 2 * MINUTE)).toBe("app");
  expect(memory.tooOldFor(NOW)).toBeNull();
  memory.sawUpgradesLeft(15, NOW);
  memory.forgetGame(NOW);
  expect(published.at(-1)).toBeNull();
  expect(memory.account(save, NOW)!.particleUpgradesLeft).toBe(20);
  expect(memory.tooOldFor(NOW + 5000)).toBe("game");
  expect(memory.tooOldFor(NOW + MINUTE)).toBeNull();
});

test("a Cap or Rate level that was read wins until such a Save", () => {
  const memory = createAlchemyMemory();
  memory.sawLiquidLevel(0, "rate", { level: 7, progress: 2 }, NOW);
  memory.sawLiquidLevel(0, "cap", { level: 5, progress: null }, NOW);
  const at = (builtAt: number) => {
    const liquid = memory.account(save, builtAt)!.liquids[0]!;
    return liquid === "locked" ? null : [liquid.capLevel, liquid.rateLevel];
  };
  expect(at(NOW)).toEqual([
    { level: 5, progress: null },
    { level: 7, progress: 2 },
  ]);
  const saved = { level: 0, progress: 0 };
  expect(at(NOW + 5 * MINUTE)).toEqual([saved, saved]);
  memory.forgetGame(NOW);
  expect(at(NOW)).toEqual([saved, saved]);
});

test("a Prisma bubble that was made is known until such a Save", () => {
  const memory = createAlchemyMemory();
  const held = alchemySave({
    levels: { 0: 5, 36: 5 },
    fragments: 25,
    builtAt: NOW,
  });
  memory.sawPrismatic(36, NOW, 10);
  memory.sawPrismatic(0, NOW);
  const at = (builtAt: number) => {
    const alchemy = memory.account(held, builtAt)!;
    return [[...alchemy.prismaticBubbleFlatIndices!], alchemy.prismaFragments];
  };
  expect(at(NOW)).toEqual([[36, 0], 15]);
  expect(at(NOW + 5 * MINUTE)).toEqual([[], 25]);
});

test("what a cauldron's panel showed wins until such a Save, each by its age", () => {
  const memory = createAlchemyMemory();
  memory.sawCauldron(0, { cost: { level: 100, progress: 3 } }, NOW);
  memory.sawCauldron(0, { bubblesFound: 7, progress: 40 }, NOW + 3 * MINUTE);
  const at = (builtAt: number) => {
    const { cauldrons, discounts } = memory.account(save, builtAt)!;
    const { cost, bubblesFound, progress } = cauldrons[0]!;
    return [cost.level, discounts.costBoost[0]!.least, bubblesFound, progress];
  };
  const saved = at(NOW + 9 * MINUTE);
  expect(saved.slice(0, 2)).toEqual([0, 0]);
  expect(at(NOW)).toEqual([100, 45, 7, 40]);
  expect(at(NOW + 6 * MINUTE)).toEqual([0, 0, 7, 40]);
});

test("Pay 2 Win levels and the coins they took are known until such a Save", () => {
  const memory = createAlchemyMemory();
  const held = alchemySave({ levels: { 0: 5 }, coins: 1000, builtAt: NOW });
  const upgrade = { group: "vials", kind: "rng" } as const;
  memory.sawPaidLevel(upgrade, 1, NOW);
  memory.sawPaidLevel(upgrade, 2, NOW);
  memory.spentCoins(300, NOW);
  memory.spentCoins(400, NOW);
  const at = (builtAt: number) => {
    const { coins, payToWin } = memory.account(held, builtAt)!;
    return [coins, payToWin.vials.rng.level];
  };
  expect(at(NOW)).toEqual([300, 2]);
  expect(at(NOW + 5 * MINUTE)).toEqual([1000, 0]);
});
