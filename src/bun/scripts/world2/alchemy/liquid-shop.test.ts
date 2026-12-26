// The Bargain Tags of the liquid shop on a fake Game (#700).

import { expect, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import { tagsPrice } from "../../../../shared/alchemy/formulas";
import { createLiquidShop } from "./liquid-shop";
import { createAlchemyMemory } from "./memory";
import { alchemySave } from "./testing/alchemy-save";
import { createAlchemySim, type SimOptions } from "./testing/alchemy-sim";

const UNKNOWN = { held: null, boughtToday: null };

const setUp = ({
  tags = 0,
  ...options
}: Partial<SimOptions> & { tags?: number } = {}) => {
  const save = alchemySave({ levels: {}, tags, builtAt: 1 });
  const sim = createAlchemySim({
    save,
    levels: {},
    left: 0,
    discounts: parseAlchemy(save)!.discounts,
    ...options,
  });
  const memory = createAlchemyMemory();
  return { ...sim, shop: createLiquidShop({ ...sim.deps, memory }) };
};

test("a look says what is held, and buys nothing", async () => {
  const { shop, state } = setUp({
    tags: 3,
    tagsBought: 10,
    liquids: [1, 2100, 30, 4],
  });
  expect(await shop.look(UNKNOWN)).toEqual({
    held: 3,
    boughtToday: 10,
    have: ["2.1K", "30"],
  });
  expect(state.clicks).toEqual(["tab liquid", "shelf", "tag"]);
  // It is open now: a second click would close it.
  await shop.look(UNKNOWN);
  expect(state.clicks).toHaveLength(3);
});

test("the first tags of a day cost the same: what was known counts", async () => {
  expect(
    (await setUp().shop.look({ held: 0, boughtToday: 1 })).boughtToday
  ).toBe(1);
  // Other tags are held than was known, so more may have been bought.
  expect(
    (await setUp({ tags: 1 }).shop.look({ held: 0, boughtToday: 0 }))
      .boughtToday
  ).toBe(2);
  expect((await setUp().shop.look(UNKNOWN)).boughtToday).toBe(2);
});

test("it fills up to 90% and counts what it bought", async () => {
  const { shop, state } = setUp({ tags: 6, tagsBought: 6 });
  let bought = 0;
  const tags = await shop.fill({ held: 6, boughtToday: 6 }, 10, (count) => {
    bought += count;
  });
  expect(tags).toMatchObject({ held: 8, boughtToday: 8 });
  expect(bought).toBe(2);
  expect(state).toMatchObject({ tags: 8, tagsBought: 8 });
});

test("dearer than was planned: none is bought", async () => {
  const { shop, state } = setUp({ tagsBought: 12 });
  await expect(
    shop.fill({ held: 0, boughtToday: 0 }, tagsPrice(8, 0), () => {})
  ).rejects.toThrow("more than was planned");
  expect(state.tagsBought).toBe(12);
});

test("too little liquid for one: PURCHASE is not clicked", async () => {
  const { shop, state } = setUp({ tagsBought: 12, liquids: [9, 9, 2, 9] });
  await expect(shop.fill(UNKNOWN, 1e6, () => {})).rejects.toThrow(
    "cannot be paid"
  );
  expect(state.clicks).not.toContain("purchase");
});
