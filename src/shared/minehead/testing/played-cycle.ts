import type { MineheadCycleSummary, MineheadThen } from "../cycle-summary";
import { startGame } from "../game";
import type { PlayedGame } from "../played-game";
import { LIVE, LIVE_BASE_DAMAGE } from "./kits";

const start = startGame(LIVE, 100_000 / LIVE_BASE_DAMAGE);
const RULE = {
  attackAfter: 4,
  spendBlock: false,
  goldenFirst: false,
  button: "never",
} as const;

const GAME: PlayedGame = {
  start: 1000,
  end: 61_000,
  opponent: 12,
  kit: LIVE,
  baseDamage: LIVE_BASE_DAMAGE,
  hp: 100_000,
  takenOver: false,
  chance: 0.25,
  expected: { mean: 0.8, spread: 0.2 },
  result: "lost",
  confirmed: true,
  sentAgain: 0,
  turns: [
    {
      start,
      rule: RULE,
      moves: [
        { move: "tile", at: 0, tile: 3, blueCrown: false, golden: false },
        { move: "tile", at: 1, tile: 5, blueCrown: false, golden: false },
      ],
      end: "attack",
      hit: { worked: 5000.4, shown: 5000 },
      fell: 5000,
      hp: 95_000,
      lives: 5,
    },
    {
      start,
      rule: { ...RULE, attackAfter: 3 },
      moves: [
        { move: "tile", at: 0, tile: 1, blueCrown: false, golden: false },
        { move: "depthCharge", at: 2, took: "life", known: false },
      ],
      end: "life",
      hit: null,
      fell: null,
      hp: 95_000,
      lives: 4,
    },
  ],
};

const THEN: MineheadThen = {
  opponent: 12,
  triesLeft: 1,
  mineCurrency: 60_000,
  currencyPerHour: 11_541,
  baseDamage: 5870,
  strength: 1_200_000,
  levels: [96, 6],
  researchLevel: 60,
};

/** A Minehead Cycle with one level bought and one game lost. */
export const playedCycle = (
  at: number,
  more: Partial<MineheadCycleSummary> = {}
): MineheadCycleSummary => ({
  start: at,
  end: at + 5,
  before: THEN,
  after: {
    ...THEN,
    triesLeft: 0,
    mineCurrency: 10_000,
    baseDamage: 5930,
    strength: 1_250_000,
    levels: [97, 6],
  },
  bought: [{ upgrade: 0, level: 97, cost: 50_000 }],
  games: [GAME],
  ended: "done",
  reset: null,
  why: null,
  ...more,
});
