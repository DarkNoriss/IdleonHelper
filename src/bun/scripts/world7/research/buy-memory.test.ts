import { expect, test } from "bun:test";
import { KNOWN } from "../../../../shared/research/testing/known-account";
import type { ResearchTripState } from "../../../../types/scripts";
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

test("a trip of another character keeps the rolls, the finds and the marks of the first", () => {
  let state: ResearchTripState | null = null;
  const trips = createTripMemory((now) => {
    state = now;
  });
  const reset = 1_000_000;
  trips.belongsTo(1);
  trips.sawRolls(2, 0, reset);
  trips.foundOne(26, 0);
  trips.didNotSee(27, 0, reset);
  trips.newRun();
  trips.belongsTo(2);
  expect([...trips.markedToday(1)]).toEqual([]);
  trips.didNotSee(27, 1, reset);
  trips.didNotSee(28, 1, reset);
  expect(state!).toEqual({
    rolls: { left: 2, seenAt: 0, until: reset },
    found: [26],
    notSeen: [
      { character: 1, observation: 27, until: reset },
      { character: 2, observation: 27, until: reset },
      { character: 2, observation: 28, until: reset },
    ],
  });
  trips.belongsTo(1);
  expect([...trips.markedToday(2)]).toEqual([27]);
});
