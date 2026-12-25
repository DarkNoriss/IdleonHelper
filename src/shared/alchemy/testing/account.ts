/** A made-up account for tests, with every number made up. */
import type { AlchemyData, SavedLiquid } from "@/types/alchemy";
import { SIGILS } from "../sigils";
import { VIALS } from "../vials";

export const known = (value: number) => ({ least: value, most: value });
export const at = (level: number, progress = 0) => ({ level, progress });
const paid = (highest: number) => ({ level: highest, highest });

export const liquid = (more: Partial<SavedLiquid> = {}): SavedLiquid => ({
  amount: 0,
  cap: { atLeast: 100, missing: [] },
  rate: { atLeast: 0, missing: [] },
  places: 2,
  capLevel: at(0),
  rateLevel: at(0),
  ...more,
});

/** Nothing found, nothing held, all Pay 2 Win at the highest. */
export const account = (more: Partial<AlchemyData> = {}): AlchemyData => ({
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
