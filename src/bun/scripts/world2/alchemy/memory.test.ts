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
