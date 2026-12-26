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
      switches: { ...ALCHEMY_DEFAULTS.switches, prisma: true, coins: false },
      goals: [{ flatIndex: 1, level: 700 }],
      skippedBubbles: [3, 4],
      prismaOrder: [],
      stopAt: 80,
      mostOfHeld: 25,
      skippedVials: [0, 86],
      keep: { Copper: 5000, Bits: 1 },
      coinShare: 25,
      perCauldron: 0,
      poursOverflow: true,
    };
    expect(settingsOf(JSON.parse(JSON.stringify(mine)))).toEqual(mine);
  });

  it("of an older version get the switches they lack", () => {
    expect(settingsOf({ stopAt: 80 }).switches).toEqual(
      ALCHEMY_DEFAULTS.switches
    );
    expect(
      settingsOf({ switches: { vials: false, prisma: "yes" } as never })
        .switches
    ).toEqual({ ...ALCHEMY_DEFAULTS.switches, vials: false });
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

  it("leave out Vials, items and amounts that are none", () => {
    const { skippedVials, keep, coinShare, perCauldron, poursOverflow } =
      settingsOf({
        skippedVials: [3, 3, -1, 87, "4" as never],
        keep: {
          Copper: 5000,
          OakTree: 0,
          Gold: 1.5,
          Plat: null as never,
          NoSuchItem: 7,
        },
        coinShare: 0,
        perCauldron: 5,
        poursOverflow: "yes" as never,
      });
    expect(skippedVials).toEqual([3]);
    expect(keep).toEqual({ Copper: 5000 });
    expect(coinShare).toBe(ALCHEMY_DEFAULTS.coinShare);
    expect(perCauldron).toBe(ALCHEMY_DEFAULTS.perCauldron);
    expect(poursOverflow).toBe(false);
  });

  it("reach the planner as its wishes", () => {
    const wishes = wishesOf({
      ...ALCHEMY_DEFAULTS,
      skippedBubbles: [3],
      stopAt: 80,
      mostOfHeld: 25,
      skippedVials: [7],
      keep: { Copper: 5000 },
      coinShare: 25,
      perCauldron: 2,
      poursOverflow: true,
    });
    expect(wishes).toMatchObject({
      stopAt: 80,
      mostOfHeld: 25,
      keep: { Copper: 5000 },
      coinShare: 25,
      perCauldron: 2,
      poursOverflow: true,
    });
    expect([...wishes.skipped]).toEqual([3]);
    expect([...wishes.skippedVials]).toEqual([7]);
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
