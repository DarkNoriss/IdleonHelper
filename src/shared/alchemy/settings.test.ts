import { describe, expect, it } from "bun:test";
import { BUBBLES } from "./bubbles";
import {
  ALCHEMY_DEFAULTS,
  type AlchemySettings,
  moved,
  settingsOf,
  wishesOf,
} from "./settings";

const active = BUBBLES.find((bubble) => bubble.active)!.flatIndex;

describe("the settings kept over a restart", () => {
  it("start as the defaults", () => {
    expect(settingsOf()).toEqual(ALCHEMY_DEFAULTS);
    expect(settingsOf({})).toEqual(ALCHEMY_DEFAULTS);
  });

  it("come back from their JSON as they were", () => {
    const mine: AlchemySettings = {
      goals: [{ flatIndex: 1, level: 700 }],
      skippedBubbles: [3, 4],
      prismaOrder: [],
      stopAt: 80,
      mostOfHeld: 25,
    };
    expect(settingsOf(JSON.parse(JSON.stringify(mine)))).toEqual(mine);
  });

  it("leave out what cannot be used, and keep the rest", () => {
    const { goals, skippedBubbles, prismaOrder, stopAt, mostOfHeld } =
      settingsOf({
        goals: [
          { flatIndex: 1, level: 700 },
          { flatIndex: 1, level: 900 },
          { flatIndex: 2, level: 0 },
          { flatIndex: 9999, level: 5 },
          null as never,
        ],
        skippedBubbles: [3, 3, -1],
        prismaOrder: [1, 1, active, 9999],
        stopAt: 101,
        mostOfHeld: 2.5,
      });
    expect(goals).toEqual([{ flatIndex: 1, level: 700 }]);
    expect(skippedBubbles).toEqual([3]);
    expect(prismaOrder).toEqual([1]);
    expect(stopAt).toBe(ALCHEMY_DEFAULTS.stopAt);
    expect(mostOfHeld).toBe(ALCHEMY_DEFAULTS.mostOfHeld);
  });

  it("reach the planner as its wishes", () => {
    const wishes = wishesOf({
      ...ALCHEMY_DEFAULTS,
      skippedBubbles: [3],
      stopAt: 80,
      mostOfHeld: 25,
    });
    expect(wishes).toMatchObject({ stopAt: 80, mostOfHeld: 25 });
    expect([...wishes.skipped]).toEqual([3]);
  });
});

describe("a list sorted by hand", () => {
  it("moves one entry, and not past an end", () => {
    expect(moved(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moved(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moved(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moved(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });
});
