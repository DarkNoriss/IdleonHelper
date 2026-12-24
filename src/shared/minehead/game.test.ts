import { describe, expect, it } from "bun:test";
import {
  attack,
  type GameKit,
  gameKit,
  hit,
  type MineheadGame,
  newTurn,
  pressButton,
  revealTile,
  startGame,
  takeDepthCharge,
} from "./game";
import { UPGRADE } from "./tables";
import { accountWith, kitWith, LIVE, LIVE_BASE_DAMAGE } from "./testing/kits";

/** A tile as the screen shows it; "b" behind it is a Blue Crown. */
type Seen = number | `${number}b`;

const revealAll = (kit: GameKit, game: MineheadGame, tiles: Seen[]) => {
  for (const seen of tiles) {
    if (seen === 0) {
      takeDepthCharge(kit, game);
    } else {
      revealTile(game, Number.parseInt(`${seen}`, 10), {
        blueCrown: typeof seen === "string",
        golden: false,
      });
    }
  }
};

const shownHit = (kit: GameKit, game: MineheadGame) =>
  Math.round(hit(kit, game) * LIVE_BASE_DAMAGE);

describe("the Hits seen live", () => {
  it("count a Depth Charge shown by the button as a revealed tile", () => {
    const game = startGame(LIVE, 1000);
    pressButton(game, true);
    revealAll(LIVE, game, [7]);
    expect(shownHit(LIVE, game)).toBe(101_317);
  });

  it("count a Depth Charge taken by a Block as a revealed tile", () => {
    const game = startGame(LIVE, 1000);
    pressButton(game, true);
    revealAll(LIVE, game, [7, 5, 5, 7, 0, 5, 6, 5, 7]);
    expect(game).toMatchObject({ lives: 5, blocks: 0 });
    expect(shownHit(LIVE, game)).toBe(1_611_163);
  });

  it("have a 1.2X tile and nothing to multiply before it", () => {
    const game = startGame(LIVE, 1000);
    revealAll(LIVE, game, [20]);
    expect(shownHit(LIVE, game)).toBe(0);
    revealAll(LIVE, game, [7, 5]);
    expect(shownHit(LIVE, game)).toBe(244_074);
    revealAll(LIVE, game, [5, 7]);
    expect(shownHit(LIVE, game)).toBe(630_753);
  });

  it("have the 17 safe tiles of a whole Turn", () => {
    const game = startGame(LIVE, 1000);
    pressButton(game, true);
    revealAll(LIVE, game, [7, 8, 6, 0, 6, 6, 6]);
    revealAll(LIVE, game, ["6b", 6, 6, 7, 6, 6, 8, 8, 5, 6, 7]);
    expect(shownHit(LIVE, game)).toBe(6_221_832);
    expect(game.blueCrowns).toBe(1);
  });

  it("have a crown completed by Blue Crowns of two Turns", () => {
    const game = startGame(LIVE, 1000);
    game.blueCrowns = 1;
    revealAll(LIVE, game, [6, "6b", 6, 6, 7, 6, 8]);
    expect(shownHit(LIVE, game)).toBe(1_208_372);
    revealAll(LIVE, game, ["6b"]);
    expect(shownHit(LIVE, game)).toBe(2_258_588);
    expect(game.blueCrowns).toBe(0);
  });

  it("have a Blue Crown that a lost life left standing", () => {
    const game = startGame(LIVE, 1000);
    pressButton(game, true);
    revealAll(LIVE, game, [0, "6b", 0]);
    game.turn = newTurn(LIVE, 1);
    revealAll(LIVE, game, [7, "7b", 5]);
    expect(shownHit(LIVE, game)).toBe(322_042);
    expect(game).toMatchObject({ blueCrowns: 2, lives: 4 });
    game.turn = newTurn(LIVE, 0);
    revealAll(LIVE, game, [7, 20, 6, 5, "7b", "6b", "6b"]);
    expect(shownHit(LIVE, game)).toBe(1_800_314);
  });

  it("have Final Round Fury on the last life", () => {
    const game = { ...startGame(LIVE, 1000), lives: 1 };
    revealAll(LIVE, game, [5]);
    expect(shownHit(LIVE, game)).toBe(70_788);
    game.turn = newTurn(LIVE, 0);
    revealAll(LIVE, game, [6, 6, 7, 5, 6]);
    expect(shownHit(LIVE, game)).toBe(775_301);
  });

  it("take from the HP what they show", () => {
    const game = startGame(LIVE, 10_975_725 / LIVE_BASE_DAMAGE);
    revealAll(LIVE, game, [7, "7b", 5]);
    attack(LIVE, game);
    expect(Math.round(game.hp * LIVE_BASE_DAMAGE)).toBe(10_653_683);
  });
});

describe("the start of a Minehead game", () => {
  it("has what the upgrades give, and no Blue Crown or additive yet", () => {
    expect(startGame(LIVE, 1000, 2)).toMatchObject({
      hp: 1000,
      lives: 5,
      blocks: 1,
      goldenTiles: 4,
      buttonUses: 1,
      additive: 0,
      blueCrowns: 0,
      turn: { hidden: 28, golden: 2, depthCharges: 3, revealed: 0 },
    });
  });

  it("has a Golden Tile more from the Jelly Operator", () => {
    const account = accountWith({}, { jellyBosses: 46 });
    const outside = { depthCharges: 1, square146: 0, square166: 0 };
    expect(gameKit(account, outside)!.goldenTiles).toBe(1);
  });

  it("is unknown while something it needs is", () => {
    const known = { depthCharges: 1, square146: 0, square166: 0 };
    const account = accountWith({});
    for (const missing of Object.keys(known)) {
      expect(gameKit(account, { ...known, [missing]: null })).toBeNull();
    }
    const upgradeLevels = [...account.upgradeLevels];
    upgradeLevels[UPGRADE.jackpotTime] = null;
    expect(gameKit({ ...account, upgradeLevels }, known)).toBeNull();
    expect(gameKit({ ...account, jellyBosses: null }, known)).toBeNull();
  });
});

describe("a tile", () => {
  const kit = kitWith({ gridExpansion: 16 });
  /** The damage of one tile of 5 and these. */
  const with5 = (...tiles: number[]) => {
    const game = startGame(kit, 1000);
    revealAll(kit, game, [5, ...tiles]);
    return hit(kit, game);
  };

  it("adds its number: 10 to 18 one more, and 19 takes one away", () => {
    expect([1, 9, 10, 18, 19].map((tile) => with5(tile) - 5)).toEqual([
      1, 9, 11, 19, -1,
    ]);
  });

  it("multiplies the Turn, but the x8 one by nothing", () => {
    expect(
      [20, 21, 22, 23, 24, 25, 26, 27, 28, 29].map((tile) => with5(tile) / 5)
    ).toEqual([1.2, 1.4, 1.6, 2, 3, 4, 5, 6, 7, 1]);
    expect(with5(23, 24)).toBe(30);
  });

  it("adds to the additive bonus", () => {
    const bonuses = [40, 41, 42, 43, 44, 45, 46, 47, 48, 49].map((tile) => {
      const game = startGame(kit, 1000);
      revealAll(kit, game, [tile]);
      return game.additive;
    });
    expect(bonuses).toEqual([
      10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000,
    ]);
    expect(with5(43, 42)).toBe(12.5);
  });

  it("that cannot be read counts as revealed and adds nothing", () => {
    const combos = kitWith({ bigHitCombos: 10 });
    const game = startGame(combos, 1000);
    revealAll(combos, game, [5]);
    revealTile(game, null, { blueCrown: false, golden: false });
    expect(hit(combos, game)).toBe(6);
  });

  it("uses up a Golden Tile when it is one", () => {
    const golden = kitWith({ goldenTiles: 3 });
    const game = startGame(golden, 1000, 2);
    revealTile(game, 5, { blueCrown: false, golden: true });
    expect(game).toMatchObject({ goldenTiles: 2, turn: { golden: 1 } });
  });
});

describe("the combo", () => {
  it("adds square 146 to Big Hit Combos", () => {
    const kit = kitWith({ bigHitCombos: 10 }, { square146: 15 });
    const game = startGame(kit, 1000);
    revealAll(kit, game, [2, 2]);
    expect(hit(kit, game)).toBe(6);
  });
});

describe("a Depth Charge", () => {
  it("costs the life and leaves the additive bonus and Blue Crowns", () => {
    const kit = kitWith({ tripleCrownHunter: 1 });
    const game = startGame(kit, 1000);
    revealAll(kit, game, ["43b", "5b"]);
    expect(takeDepthCharge(kit, game)).toBe("life");
    game.turn = newTurn(kit, 0);
    expect(game).toMatchObject({ lives: 2, additive: 100, blueCrowns: 2 });
    revealAll(kit, game, [5]);
    expect(hit(kit, game)).toBe(10);
  });

  it("gives a Block for the last life with Clutch Overtime Block", () => {
    const kit = kitWith({ clutchOvertimeBlock: 1 });
    const game = startGame(kit, 1000);
    takeDepthCharge(kit, game);
    expect(game).toMatchObject({ lives: 2, blocks: 0 });
    takeDepthCharge(kit, game);
    expect(game).toMatchObject({ lives: 1, blocks: 1 });
    expect(takeDepthCharge(kit, game)).toBe("block");
    expect(takeDepthCharge(kit, game)).toBe("life");
    expect(game).toMatchObject({ lives: 0, blocks: 0 });
  });
});
