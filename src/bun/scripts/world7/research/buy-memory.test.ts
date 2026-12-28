import { expect, test } from "bun:test";
import { KNOWN } from "../../../../shared/research/testing/known-account";
import { createBuyMemory } from "./buy-memory";
import { createTripMemory } from "./memory";

test("a buy counts for the character that made it, until a newer Save", () => {
  const buys = createBuyMemory();
  buys.bought(1, { square: 48, level: 1 }, 1000);
  const levelFor = (character: number) =>
    buys.withBought(character, KNOWN, 500).squares[48]!.level;
  expect([levelFor(1), levelFor(2)]).toEqual([1, 0]);
  expect(buys.withBought(1, KNOWN, 1_000_000)).toBe(KNOWN);
});

test("what a trip found is dropped when another character is active", () => {
  const trips = createTripMemory();
  trips.belongsTo(1);
  trips.foundOne(26, 0);
  expect(trips.trip(0).found).toEqual([26]);
  trips.belongsTo(2);
  expect(trips.trip(0).found).toEqual([]);
});
