import { describe, expect, it } from "bun:test";
import type { AlchemyData, SavedLiquid } from "@/types/alchemy";
import {
  type AlchemyWishes,
  DEFAULT_ALCHEMY_WISHES,
  planAlchemyDay,
  type SeenInGame,
} from "./day-plan";
import { liquidLevelPrice } from "./liquid-jobs";
import { SIGILS } from "./sigils";
import { VIALS } from "./vials";

// Every number is made up.

const known = (value: number) => ({ least: value, most: value });
const at = (level: number, progress = 0) => ({ level, progress });
const paid = (highest: number) => ({ level: highest, highest });

const liquid = (more: Partial<SavedLiquid> = {}): SavedLiquid => ({
  amount: 0,
  cap: { atLeast: 100, missing: [] },
  rate: { atLeast: 0, missing: [] },
  places: 2,
  capLevel: at(0),
  rateLevel: at(0),
  ...more,
});

/** Nothing found, nothing held, all Pay 2 Win at the highest. */
const account = (more: Partial<AlchemyData> = {}): AlchemyData => ({
  bubbleLevels: Array.from({ length: 4 }, () => Array(35).fill(0)),
  prismaFragments: 0,
  prismaticBubbleFlatIndices: new Set(),
  prismaMultiplier: {
    value: 2,
    most: 2,
    breakdown: {} as AlchemyData["prismaMultiplier"]["breakdown"],
    missing: [],
  },
  discounts: {
    bargain: Array(4).fill(known(0)),
    costBoost: Array(4).fill(known(0)),
    barleyBrew: known(0),
    undevelopedCosts: known(0),
    tags: 0,
    achievement: false,
  },
  tagsBoughtToday: 0,
  extraLevels: known(0),
  vialLevels: VIALS.map(() => 13),
  particles: 0,
  particleUpgradesLeft: 0,
  boron: 0,
  cauldrons: Array.from({ length: 4 }, () => ({
    progress: 0,
    speed: at(170),
    luck: at(170),
    cost: at(170),
    extra: at(170),
    bubblesFound: 0,
    places: 2,
  })),
  liquids: [liquid(), liquid(), liquid(), liquid()],
  payToWin: {
    cauldrons: Array.from({ length: 4 }, () => ({
      speed: paid(150),
      newBubble: paid(125),
      boostReq: paid(100),
    })),
    liquids: Array.from({ length: 4 }, () => ({
      regen: paid(100),
      capacity: paid(80),
    })),
    vials: { attempts: paid(15), rng: paid(45) },
    player: { speed: paid(100), exp: paid(100) },
  },
  sigils: SIGILS.map(() => ({
    tier: 4,
    charge: 0,
    opened: [true, true, true, true, true],
  })),
  sigilRate: { atLeast: 1, missing: [] },
  sigilsCharge: true,
  sigilSkips: 0,
  workers: [{ character: 0, level: 10, post: "none" }],
  vialAttemptsLeft: 0,
  coins: 0,
  overflowLevel: 0,
  storage: {},
  uncountedStacks: [],
  buildingSalts: [0, 0, 0, 0, 0, 0],
  ...more,
});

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
    expect(first(4).vials.levels).toHaveLength(1);
  });

  it("goes to Cap and Rate only with what the others left", () => {
    const over = (amount: number) =>
      plan(
        {
          vialLevels,
          storage: { Copper: 100 },
          liquids: [liquid({ amount }), liquid(), liquid(), liquid()],
        },
        { caps: [10, 100, 100, 100] }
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
