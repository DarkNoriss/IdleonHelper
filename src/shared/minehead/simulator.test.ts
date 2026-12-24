import { describe, expect, it } from "bun:test";
import { seeded } from "../seeded";
import { clickButton, clickTile, dealGrid } from "./deal";
import {
  attack,
  type GameKit,
  type MineheadGame,
  newTurn,
  revealTile,
  startGame,
} from "./game";
import {
  nextMove,
  type PlayRule,
  simulateGame,
  simulateNewGame,
} from "./simulator";
import { kitWith, LIVE, LIVE_BASE_DAMAGE } from "./testing/kits";

const ONE_TILE: PlayRule = {
  attackAfter: 1,
  spendBlock: false,
  goldenFirst: false,
  button: "never",
};

/** Everything a game can have, for an account far ahead. */
const RICH = kitWith(
  {
    numbas: 10,
    gridExpansion: 11,
    bettahNumbahs: 72,
    extraLives: 2,
    goldenTiles: 7,
    bigHitCombos: 40,
    boomBlocker: 2,
    finalRoundFury: 9,
    multiplierMadness: 4,
    moarMoarMultis: 30,
    tripleCrownHunter: 40,
    crownCraze: 20,
    legalCheatingButton: 4,
    awesomeAdditives: 3,
    alwaysAdding: 30,
    clutchOvertimeBlock: 1,
    jackpotTime: 100,
    recordBreakingJackpots: 2,
  },
  { depthCharges: 5, square146: 10, square166: 2 }
);

const hpOf = (shown: number) => shown / LIVE_BASE_DAMAGE;

/** How many of these games are won, and the HP they take on average. */
const simulated = (kit: GameKit, hp: number, rule: PlayRule, games: number) => {
  let won = 0;
  let taken = 0;
  let turns = 0;
  for (let seed = 0; seed < games; seed++) {
    const game = simulateNewGame(kit, hp, rule, seed);
    won += game.won ? 1 : 0;
    taken += Math.min(hp, hp - game.hp);
    turns += game.turns;
  }
  return { won: won / games, taken: taken / games, turns: turns / games };
};

/** The same on dealt grids, one click after the other. */
const playedOnGrids = (
  kit: GameKit,
  hp: number,
  rule: PlayRule,
  games: number
) => {
  let won = 0;
  let taken = 0;
  let turns = 0;
  for (let n = 0; n < games; n++) {
    const random = seeded(1_000_000 + n);
    const game = startGame(kit, hp);
    while (game.hp > 0 && game.lives > 0) {
      turns++;
      const grid = dealGrid(kit, game.goldenTiles, random);
      game.turn = newTurn(kit, grid.filter(({ golden }) => golden).length);
      for (;;) {
        const move = nextMove(kit, game, rule);
        if (move === "attack") {
          attack(kit, game);
          break;
        }
        if (move === "button") {
          clickButton(game, grid, random);
          continue;
        }
        const places = grid.flatMap(({ revealed, saved, golden }, i) =>
          !revealed && !saved && golden === (move === "golden") ? [i] : []
        );
        const at = places[Math.floor(random() * places.length)]!;
        if (clickTile(kit, game, grid, at, random) === "life") {
          break;
        }
      }
    }
    won += game.hp <= 0 ? 1 : 0;
    taken += Math.min(hp, hp - game.hp);
  }
  return { won: won / games, taken: taken / games, turns: turns / games };
};

describe("a simulated game", () => {
  const games = 6000;
  const cases: [string, GameKit, number, PlayRule][] = [
    ["one tile a Turn", LIVE, 280, ONE_TILE],
    [
      "a Block, Golden Tiles and the button",
      LIVE,
      600,
      {
        attackAfter: 6,
        spendBlock: true,
        goldenFirst: false,
        button: "always",
      },
    ],
    [
      "everything there is",
      RICH,
      9000,
      {
        attackAfter: 8,
        spendBlock: true,
        goldenFirst: true,
        button: "lastLife",
      },
    ],
  ];
  it.each(cases)("goes as on dealt grids: %s", (_, kit, hp, rule) => {
    const a = simulated(kit, hp, rule, games);
    const b = playedOnGrids(kit, hp, rule, games);
    expect(b.won).toBeGreaterThan(0.1);
    expect(b.won).toBeLessThan(0.9);
    // 3.5 times what chance makes of 6,000 games against 6,000
    expect(Math.abs(a.won - b.won)).toBeLessThan(0.032);
    expect(Math.abs(a.taken / b.taken - 1)).toBeLessThan(0.03);
    expect(Math.abs(a.turns / b.turns - 1)).toBeLessThan(0.03);
  });

  // The throwaway simulator that chose the play of the live games (#541, #544)
  // gave these chances for the upgrades of that day.
  it.each([
    ["the 13th Opponent", 3, 2_822_824, 7, false, 0.96],
    ["the 14th", 4, 10_975_725, 18, true, 0.135],
  ])(
    "has the chance it had against %s",
    (_, depthCharges, hp, attackAfter, goldenFirst, chance) => {
      const kit = { ...LIVE, depthCharges };
      const rule: PlayRule = {
        attackAfter,
        spendBlock: true,
        goldenFirst,
        button: "always",
      };
      const { won } = simulated(kit, hpOf(hp), rule, 10_000);
      expect(Math.abs(won - chance)).toBeLessThan(0.015);
    }
  );

  it("beats a hard Opponent almost never with one tile a Turn", () => {
    const kit = { ...LIVE, depthCharges: 4 };
    const { won } = simulated(kit, hpOf(10_975_725), ONE_TILE, 5000);
    expect(won).toBeLessThan(0.002);
  });

  it("is the same for the same seed and state, which it leaves alone", () => {
    const start = startGame(RICH, 9000, 2);
    const before = structuredClone(start);
    const rule: PlayRule = { ...ONE_TILE, attackAfter: 6, button: "always" };
    const play = (seed: number) => simulateGame(RICH, start, rule, seed);
    expect(play(7)).toEqual(play(7));
    expect(play(7)).not.toEqual(play(8));
    expect(start).toEqual(before);
    expect(simulateNewGame(RICH, 9000, rule, 7)).toEqual(
      simulateNewGame(RICH, 9000, rule, 7)
    );
  });

  it("says against endless HP what it would have beaten", () => {
    const rule: PlayRule = { ...ONE_TILE, attackAfter: 6 };
    for (let seed = 0; seed < 300; seed++) {
      const { beats, won } = simulateNewGame(LIVE, Infinity, rule, seed);
      expect(won).toBe(false);
      expect(simulateNewGame(LIVE, beats * 0.999, rule, seed).won).toBe(true);
      expect(simulateNewGame(LIVE, beats * 1.001, rule, seed).won).toBe(false);
    }
  });
});

/** On the last life with 5 of 28 tiles revealed, a sum of 31. */
const midTurn = (more: Partial<MineheadGame["turn"]> = {}): MineheadGame => {
  const game = startGame(LIVE, 100);
  return {
    ...game,
    lives: 1,
    blocks: 0,
    buttonUses: 0,
    goldenTiles: 1,
    turn: {
      ...newTurn(LIVE, 0),
      hidden: 23,
      revealed: 5,
      safe: 5,
      sum: 31,
      clicked: true,
      ...more,
    },
  };
};

const chances = (state: MineheadGame, rule: PlayRule) => {
  let won = 0;
  let turns = 0;
  for (let seed = 0; seed < 4000; seed++) {
    const game = simulateGame(LIVE, state, rule, seed);
    won += game.won ? 1 : 0;
    turns += game.turns;
  }
  return { won: won / 4000, turns: turns / 4000 };
};

describe("a game taken over in the middle of a Turn", () => {
  it("keeps what the Turn has shown", () => {
    // 31 x 2.3 x 1.18 is 84 of the 100 HP: one safe tile more wins, whatever
    // it is, and 20 of the 23 hidden ones are safe
    const rule: PlayRule = { ...ONE_TILE, attackAfter: 6 };
    const { won, turns } = chances(midTurn(), rule);
    expect(Math.abs(won - 20 / 23)).toBeLessThan(0.02);
    expect(turns).toBeLessThan(1.05);
  });

  it("wins at once when the Hit is enough", () => {
    const game = simulateGame(LIVE, { ...midTurn(), hp: 84 }, ONE_TILE, 1);
    expect(game).toMatchObject({ won: true, turns: 1 });
  });

  it("never clicks a Depth Charge that is known", () => {
    const known = midTurn({ depthCharges: 1, knownDepthCharges: 1 });
    const rule: PlayRule = { ...ONE_TILE, attackAfter: 6 };
    expect(chances({ ...known, hp: 84.5 }, rule).won).toBe(1);
  });
});

describe("a Play rule", () => {
  const kit = kitWith({
    gridExpansion: 7,
    goldenTiles: 2,
    boomBlocker: 1,
    legalCheatingButton: 1,
  });
  /** A game with one Golden Tile marked and these safe tiles of 5 revealed. */
  const after = (safe: number): MineheadGame => {
    const game = startGame(kit, 1000, 1);
    for (let n = 0; n < safe; n++) {
      revealTile(game, 5, { blueCrown: false, golden: false });
    }
    return game;
  };
  const rule: PlayRule = { ...ONE_TILE, attackAfter: 4 };
  const move = (game: MineheadGame, more: Partial<PlayRule> = {}) =>
    nextMove(kit, game, { ...rule, ...more });

  it("reveals plain tiles, the Golden Tiles last, and then attacks", () => {
    expect([0, 1, 2, 3, 4].map((safe) => move(after(safe)))).toEqual([
      "plain",
      "plain",
      "plain",
      "golden",
      "attack",
    ]);
  });

  it("reveals Golden Tiles first when told", () => {
    expect(move(after(0), { goldenFirst: true })).toBe("golden");
  });

  it("goes on while a Block is left when told", () => {
    expect(move(after(4), { spendBlock: true })).not.toBe("attack");
    expect(move({ ...after(4), blocks: 0 }, { spendBlock: true })).toBe(
      "attack"
    );
  });

  it("uses the button always or on the last life", () => {
    const last = { ...after(0), lives: 1 };
    expect(move(after(0), { button: "always" })).toBe("button");
    expect(move(after(0), { button: "lastLife" })).toBe("plain");
    expect(move(last, { button: "lastLife" })).toBe("button");
    expect(move({ ...last, buttonUses: 0 }, { button: "always" })).toBe(
      "plain"
    );
    const broke = after(0);
    broke.turn.buttonBroke = true;
    expect(move(broke, { button: "always" })).toBe("plain");
  });

  it("attacks at once when the Hit beats the Opponent", () => {
    const game = { ...after(1), hp: 5 };
    expect(move(game, { spendBlock: true, button: "always" })).toBe("attack");
  });

  it("does not attack without damage while a safe tile is left", () => {
    const game = after(0);
    for (let n = 0; n < 5; n++) {
      revealTile(game, 20, { blueCrown: false, golden: false });
    }
    expect(move(game)).toBe("golden");
  });

  it("attacks when only Depth Charges are left", () => {
    const game = after(2);
    game.turn = { ...game.turn, hidden: 3, golden: 0 };
    expect(move(game)).toBe("attack");
  });
});
