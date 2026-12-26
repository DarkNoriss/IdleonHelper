import { describe, expect, it } from "bun:test";
import type { AlchemyData } from "@/types/alchemy";
import {
  type AlchemyWishes,
  DEFAULT_ALCHEMY_WISHES,
  planAlchemyDay,
  type SeenInGame,
} from "./day-plan";
import { liquidLevelPrice } from "./liquid-jobs";
import { account, at, liquid } from "./testing/account";
import { VIALS } from "./vials";

// Every number is made up.

const SEEN: SeenInGame = {
  particleUpgradesADay: 0,
  coinsAtFirstLook: 0,
  coinsSpentToday: 0,
  caps: [100, 100, 100, 100],
  hoursToNextLook: 0,
  sigilsCharge: null,
};

const plan = (
  more: Partial<AlchemyData> = {},
  seen: Partial<SeenInGame> = {},
  wishes: AlchemyWishes = DEFAULT_ALCHEMY_WISHES
) => planAlchemyDay(account(more), wishes, { ...SEEN, ...seen });

describe("the liquid of a day", () => {
  // Copper Corona, at level 1, takes 3 of liquid 1 and 100 Copper.
  const vialLevels = VIALS.map(({ vial }) => (vial === 0 ? 1 : 13));
  const stored = { capLevel: at(0, liquidLevelPrice(0)) };
  const first = (amount: number) =>
    plan({
      vialLevels,
      storage: { Copper: 100 },
      liquids: [liquid({ amount, ...stored }), liquid(), liquid(), liquid()],
    });

  it("goes to stored progress before the Vials", () => {
    expect(first(3).stored.clicks).toHaveLength(1);
    expect(first(3).vials.levels).toEqual([]);
    expect(first(3).vials.notPaid[0]?.why).toBe("tooLittleLiquid");
    // A click can take two.
    expect(first(4).vials.levels).toEqual([]);
    expect(first(5).vials.levels).toHaveLength(1);
  });

  it("goes to Cap and Rate only with what the others left", () => {
    const over = (amount: number) =>
      plan(
        {
          vialLevels,
          storage: { Copper: 100 },
          liquids: [liquid({ amount }), liquid(), liquid(), liquid()],
        },
        { caps: [10, 100, 100, 100] },
        { ...DEFAULT_ALCHEMY_WISHES, poursOverflow: true }
      ).overflow;
    // 13 less 3 for the Vial is just the cap.
    expect(over(13).spends).toEqual([]);
    expect(over(15).spends).toMatchObject([{ liquid: 0, amount: 2 }]);
  });

  it("goes to Particle upgrades before all else", () => {
    // Warriors Rule, second of Power, at a level where it costs 1B: 100
    // particles or so, and some 50 of a liquid.
    const bubbleLevels = account().bubbleLevels.map((row, i) =>
      row.map((level, place) => (i === 0 && place === 1 ? 1000 : level))
    );
    const day = (particleUpgradesLeft: number) =>
      plan({
        bubbleLevels,
        boron: 1,
        particles: 1e9,
        particleUpgradesLeft,
        liquids: Array.from({ length: 4 }, () =>
          liquid({ amount: 60, ...stored })
        ),
      });
    const { particles, stored: clicks } = day(1);
    const [upgrade] = particles!.upgrades;
    expect(upgrade).toMatchObject({ level: 1000 });
    const [{ liquid: used, amount }] = upgrade!.liquids as [
      { liquid: number; amount: number },
    ];
    expect(amount).toBeGreaterThan(50);
    expect(clicks.clicks).toHaveLength(4);
    // The rest is too little for the second.
    const tight = day(2);
    expect(tight.particles!.unused?.shortLiquids).toEqual([used]);
    expect(tight.posts.moves[0]?.to).toEqual({ at: "cauldron", cauldron: 0 });
  });

  it("is not free while the Particle upgrades are not known", () => {
    const {
      particles,
      stored: clicks,
      vials,
    } = plan({
      boron: 1,
      particleUpgradesLeft: null,
      vialLevels,
      storage: { Copper: 100 },
      liquids: [
        liquid({ amount: 50, ...stored }),
        liquid(),
        liquid(),
        liquid(),
      ],
    });
    expect(particles).toBeNull();
    expect(clicks.clicks).toEqual([]);
    expect(vials.levels).toEqual([]);
    expect(vials.notPaid[0]?.why).toBe("unknown");
  });
});

describe("the whole plan", () => {
  it("has a state for every job", () => {
    const { cauldrons, payToWin, posts, attempts } = plan();
    expect(cauldrons.map(({ next }) => next)).toEqual(
      Array(4).fill("newBubble")
    );
    expect(payToWin.state).toBe("done");
    expect(attempts.state).toBe("done");
    expect(posts.moves).toEqual([
      { character: 0, from: "none", to: { at: "cauldron", cauldron: 0 } },
    ]);
  });

  it("believes the fourth tab over what the Save cannot say", () => {
    const seen = { sigilsCharge: false };
    const cauldrons = account().cauldrons.map(() => ({
      ...account().cauldrons[0]!,
      bubblesFound: 34,
    }));
    expect(plan({ cauldrons }, seen).posts.moves[0]?.to).toEqual({
      at: "liquid",
      liquid: 0,
    });
  });
});
