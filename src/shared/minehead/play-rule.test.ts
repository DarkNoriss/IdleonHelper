import { describe, expect, it } from "bun:test";
import { type GameKit, type MineheadGame, newTurn, startGame } from "./game";
import { chanceToWin, choosePlayRule } from "./play-rule";
import { nextMove, type PlayRule } from "./simulator";
import { kitWith, LIVE, LIVE_BASE_DAMAGE, RICH } from "./testing/kits";

/** 3x3 with one Depth Charge, and half a Hit more for each revealed tile. */
const TINY = kitWith(
  { numbas: 2, bigHitCombos: 50 },
  { depthCharges: 1 }
);
const TINY_BLOCK = kitWith(
  { numbas: 2, bigHitCombos: 50, boomBlocker: 1 },
  { depthCharges: 1 }
);
/** Each number of these tiles, worked out by hand: 14% for each step on. */
const NUMBERS = [
  [1, 0.86],
  [2, 0.14 * 0.86],
  [3, 0.14 * 0.14],
] as const;

/** Which way the player goes on at a point of a Turn. */
type Play = (
  game: MineheadGame,
  attack: () => number,
  reveal: () => number
) => number;

/**
 * The exact chance to win a tiny game, by working through all that can happen.
 * It knows the few rules such a game has by itself and simulates nothing.
 */
const exactly = (kit: GameKit, hp: number, playOf: (at: MineheadGame) => Play) => {
  const known = new Map<string, number>();
  const chance = (at: MineheadGame): number => {
    if (at.hp <= 0) {
      return 1;
    }
    if (at.lives === 0) {
      return 0;
    }
    const key = [at.hp, at.lives, at.blocks].join();
    let value = known.get(key);
    if (value === undefined) {
      const start = { ...at, turn: newTurn(kit, 0) };
      value = turn(start, playOf(start));
      known.set(key, value);
    }
    return value;
  };
  const turn = (at: MineheadGame, play: Play): number => {
    const { turn: now } = at;
    const dealt = now.sum * (1 + 0.5 * now.revealed);
    if (dealt >= at.hp) {
      return 1;
    }
    const attack = () => chance({ ...at, hp: at.hp - dealt });
    const reveal = () => {
      const boom = now.depthCharges / now.hidden;
      const shown = { ...now, hidden: now.hidden - 1, revealed: now.revealed + 1 };
      const safe = NUMBERS.reduce(
        (sum, [number, odds]) =>
          sum +
          odds *
            turn(
              {
                ...at,
                turn: { ...shown, safe: now.safe + 1, sum: now.sum + number },
              },
              play
            ),
        0
      );
      if (boom === 0) {
        return safe;
      }
      const hurt =
        at.blocks > 0
          ? turn(
              {
                ...at,
                blocks: at.blocks - 1,
                turn: { ...shown, depthCharges: 0 },
              },
              play
            )
          : chance({ ...at, lives: at.lives - 1 });
      return boom * hurt + (1 - boom) * safe;
    };
    if (now.safe === 0) {
      return reveal();
    }
    return now.hidden === now.depthCharges
      ? attack()
      : play(at, attack, reveal);
  };
  return chance(startGame(kit, hp));
};

const best: Play = (_, attack, reveal) => Math.max(attack(), reveal());
const by =
  (kit: GameKit, rule: PlayRule): Play =>
  (game, attack, reveal) =>
    nextMove(kit, game, rule) === "attack" ? attack() : reveal();
const ONE_TILE: PlayRule = {
  attackAfter: 1,
  spendBlock: false,
  goldenFirst: false,
  button: "never",
};

describe("the Play rule of a Turn", () => {
  it.each([
    ["an easy tiny game", TINY, 12],
    ["a tiny game", TINY, 20],
    ["a hard tiny game", TINY, 40],
    ["a tiny game with a Block", TINY_BLOCK, 40],
  ])("comes close to the exact best play: %s", (_, kit, hp) => {
    const top = exactly(kit, hp, () => best);
    const planned = exactly(kit, hp, (game) =>
      by(kit, choosePlayRule(kit, game))
    );
    const oneTile = exactly(kit, hp, () => by(kit, ONE_TILE));
    expect(planned).toBeLessThanOrEqual(top + 1e-9);
    expect(planned).toBeGreaterThan(top - 0.03);
    expect(planned).toBeGreaterThanOrEqual(oneTile);
  });
});

describe("the same state", () => {
  it("gives the same Play rule and is left as it was", () => {
    const game = startGame(RICH, 9000, 2);
    const before = structuredClone(game);
    const rule = choosePlayRule(RICH, game);
    expect(choosePlayRule(RICH, game)).toEqual(rule);
    expect(game).toEqual(before);
  });

  it("gives the same chance to win", () => {
    expect(chanceToWin(LIVE, 500)).toEqual(chanceToWin(LIVE, 500));
  });
});

describe("a Play rule only uses what is left", () => {
  it("names no Block, Golden Tile or button when there is none", () => {
    const game = { ...startGame(LIVE, 500), blocks: 0, buttonUses: 0 };
    expect(choosePlayRule(LIVE, { ...game, goldenTiles: 0 })).toMatchObject({
      spendBlock: false,
      goldenFirst: false,
      button: "never",
    });
  });
});

describe("the chance to win", () => {
  // The chances the throwaway simulator gave for the account of the four live
  // games, each with the Play rule that is best against that Opponent (#547).
  it.each([
    ["the 13th Opponent", 3, 2_822_824, 0.96, 0.98],
    ["the 14th", 4, 10_975_725, 0.135, 0.22],
  ])("is known for %s", (_, depthCharges, hp, chance, taken) => {
    const kit = { ...LIVE, depthCharges };
    const known = chanceToWin(kit, hp / LIVE_BASE_DAMAGE);
    expect(Math.abs(known.chance - chance)).toBeLessThan(0.02);
    expect(Math.abs(known.hpTaken.mean - taken)).toBeLessThan(0.02);
    expect(known.hpTaken.spread).toBeGreaterThan(0.05);
    expect(known.hpTaken.spread).toBeLessThan(0.5);
  });

  it("is certain, with no spread, when one tile is enough", () => {
    expect(chanceToWin({ ...LIVE, depthCharges: 0 }, 1)).toMatchObject({
      chance: 1,
      hpTaken: { mean: 1, spread: 0 },
    });
  });
});
