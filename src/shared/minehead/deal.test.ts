import { describe, expect, it } from "bun:test";
import { seeded } from "../seeded";
import { clickButton, clickTile, dealGrid, type GridTile } from "./deal";
import { type GameKit, type MineheadGame, newTurn, startGame } from "./game";
import { kitWith, LIVE } from "./testing/kits";

const TURNS = 20_000;

const deals = (kit: GameKit, goldenTiles: number, turns = TURNS) => {
  const random = seeded(1);
  return Array.from({ length: turns }, () =>
    dealGrid(kit, goldenTiles, random)
  );
};

/** The share of tiles that are each of these, of those no Depth Charge took. */
const shares = (kit: GameKit, tiles: number[]) => {
  const dealt = deals(kit, 0)
    .flat()
    .filter(({ tile }) => tile !== 0);
  return tiles.map(
    (wanted) =>
      dealt.filter(({ tile }) => tile === wanted).length / dealt.length
  );
};

const expectShares = (found: number[], expected: number[]) => {
  for (const [i, share] of expected.entries()) {
    expect(found[i]).toBeCloseTo(share, 2);
  }
};

/** The Golden Tiles of many Turns, with so many left. */
const marked = (goldenTiles: number) =>
  deals(LIVE, goldenTiles).map((grid) => grid.filter(({ golden }) => golden));

describe("a dealt Turn", () => {
  it("has the numbers of the upgrades and no others", () => {
    // 720 of Bettah Numbahs: a number starts at 4.8 and goes on with 0.36216
    const kit = { ...LIVE, multipliers: null };
    expectShares(
      shares(kit, [4, 5, 6, 7, 8, 9]),
      [0, 0.1276, 0.5565, 0.2015, 0.1144, 0]
    );
  });

  it("has a -1 for 1 number in 5,000", () => {
    const kit = kitWith({ gridExpansion: 16, bettahNumbahs: 2 });
    const dealt = deals(kit, 0).flat();
    const minusOnes = dealt.filter(({ tile }) => tile === 19).length;
    expect(minusOnes / dealt.length).toBeCloseTo(0.0002, 4);
    const without = kitWith({ gridExpansion: 16, bettahNumbahs: 1 });
    expect(shares(without, [19])).toEqual([0]);
  });

  it("has multipliers, the first step up not held by the upgrade", () => {
    // 600 of Moar Moar Multi's: 8% of tiles, 1.4X or better at once
    const kit = kitWith({
      gridExpansion: 16,
      multiplierMadness: 1,
      moarMoarMultis: 100,
    });
    expectShares(shares(kit, [20, 21, 22, 23]), [0, 0.04, 0.04, 0]);
  });

  it("has additives over multipliers", () => {
    const kit = kitWith({
      gridExpansion: 16,
      multiplierMadness: 1,
      awesomeAdditives: 2,
    });
    // 7% additives, 14% of them one step up; 5% multipliers of the rest
    expectShares(shares(kit, [40, 41, 42, 20]), [0.0602, 0.0098, 0, 0.0465]);
  });

  it("has a Jackpot at most, with the odds of each tile", () => {
    const kit = kitWith(
      { gridExpansion: 16, jackpotTime: 100, awesomeAdditives: 1 },
      { depthCharges: 9 }
    );
    const jackpots = deals(kit, 0).map(
      (grid) => grid.filter(({ tile }) => tile === 30).length
    );
    expect(Math.max(...jackpots)).toBe(1);
    // 2% a tile unless an additive takes its place, 72 tiles: 74.3%, and a
    // Depth Charge lands on 1 in 8
    expect(jackpots.filter((n) => n === 1).length / TURNS).toBeCloseTo(0.65, 1);
  });

  it("has as many Depth Charges every time, everywhere alike", () => {
    const grids = deals(LIVE, 4);
    const at = LIVE_TILES.map(
      (i) => grids.filter((grid) => grid[i]!.tile === 0).length / TURNS
    );
    expect(at.reduce((a, b) => a + b)).toBeCloseTo(3, 9);
    for (const share of at) {
      expect(share).toBeCloseTo(3 / 28, 1);
    }
  });

  it("fills a grid that is smaller than the Depth Charges", () => {
    const kit = kitWith({}, { depthCharges: 19 });
    expect(shares(kit, [1, 2])).toEqual([Number.NaN, Number.NaN]);
    expect(deals(kit, 0, 1)[0]).toHaveLength(9);
  });

  it("marks safe tiles golden, never more than are left", () => {
    expect(marked(4).every((all) => all.every(({ tile }) => tile !== 0))).toBe(
      true
    );
    // 25 safe tiles with 2 in 28 each
    const mean = marked(25).reduce((sum, all) => sum + all.length, 0) / TURNS;
    expect(mean).toBeCloseTo(25 / 14, 1);
    expect(Math.max(...marked(1).map((all) => all.length))).toBe(1);
    expect(Math.max(...marked(0).map((all) => all.length))).toBe(0);
  });

  it("marks more golden tiles with many of them", () => {
    // 12% to 40% of 20 instead of 2: 5.2 of 72 for each of 71 safe tiles
    const kit = kitWith(
      { gridExpansion: 16, goldenTiles: 20 },
      { depthCharges: 1 }
    );
    const mean = deals(kit, 20)
      .flat()
      .filter(({ golden }) => golden).length;
    expect(mean / TURNS).toBeCloseTo((71 * 5.2) / 72, 0);
  });

  it("has Blue Crowns behind safe tiles only, with their odds", () => {
    const kit = kitWith({
      gridExpansion: 16,
      tripleCrownHunter: 1,
      crownCraze: 20,
    });
    const crowned = deals(kit, 0)
      .flat()
      .filter(({ blueCrown }) => blueCrown);
    expect(crowned.every(({ tile }) => tile !== 0)).toBe(true);
    expect(crowned.length / (TURNS * 69)).toBeCloseTo(0.08, 2);
  });

  it("is the same for the same seed", () => {
    expect(dealGrid(LIVE, 4, seeded(5))).toEqual(dealGrid(LIVE, 4, seeded(5)));
    expect(dealGrid(LIVE, 4, seeded(5))).not.toEqual(
      dealGrid(LIVE, 4, seeded(6))
    );
  });
});

const LIVE_TILES = Array.from({ length: 28 }, (_, i) => i);

const grid = (...tiles: number[]): GridTile[] =>
  tiles.map((tile) => ({
    tile,
    blueCrown: false,
    golden: false,
    revealed: false,
    saved: false,
  }));

/** A game in a Turn with this grid. */
const gameOn = (kit: GameKit, tiles: GridTile[]): MineheadGame => {
  const game = startGame(kit, 1000);
  const count = (is: (tile: GridTile) => boolean) => tiles.filter(is).length;
  game.turn = {
    ...newTurn(
      kit,
      count(({ golden }) => golden)
    ),
    hidden: tiles.length,
    depthCharges: count(({ tile }) => tile === 0),
  };
  return game;
};

const always = () => 0;
const never = () => 0.999;

describe("a click", () => {
  it("reveals a tile, and a second one there does nothing", () => {
    const tiles = grid(5, 0, 7);
    const game = gameOn(LIVE, tiles);
    expect(clickTile(LIVE, game, tiles, 0, never)).toBe("safe");
    expect(clickTile(LIVE, game, tiles, 0, never)).toBe("nothing");
    expect(game.turn).toMatchObject({ hidden: 2, revealed: 1, sum: 5 });
    expect(tiles[0]!.revealed).toBe(true);
  });

  it("on a Jackpot reveals 3 more, never a Depth Charge", () => {
    const kit = kitWith({ gridExpansion: 16, goldenTiles: 1 });
    const tiles = grid(30, 0, 5, 0, 5, 5, 5);
    tiles[2]!.golden = true;
    tiles[2]!.blueCrown = true;
    const game = gameOn(kit, tiles);
    clickTile(kit, game, tiles, 0, always);
    expect(game.turn).toMatchObject({
      revealed: 4,
      safe: 4,
      sum: 15,
      depthCharges: 2,
      golden: 0,
    });
    expect(game).toMatchObject({ goldenTiles: 0, blueCrowns: 1 });
    const few = grid(30, 0, 5);
    clickTile(kit, gameOn(kit, few), few, 0, always);
    expect(few.map(({ revealed }) => revealed)).toEqual([true, false, true]);
  });

  it("reveals more with Record Breaking Jackpots", () => {
    const kit = kitWith({ recordBreakingJackpots: 2 });
    const tiles = grid(30, 1, 1, 1, 1, 1, 1);
    const game = gameOn(kit, tiles);
    clickTile(kit, game, tiles, 0, always);
    expect(game.turn.revealed).toBe(6);
  });
});

describe("square 166", () => {
  const kit = kitWith({ boomBlocker: 1 }, { square166: 1 });

  it("saves from the first click with 60%", () => {
    const random = seeded(3);
    let saved = 0;
    for (let i = 0; i < TURNS; i++) {
      const tiles = grid(0, 5);
      const outcome = clickTile(kit, gameOn(kit, tiles), tiles, 0, random);
      saved += outcome === "saved" ? 1 : 0;
    }
    expect(saved / TURNS).toBeCloseTo(0.6, 1);
    expect(Math.abs(saved / TURNS - 0.6)).toBeLessThan(0.015);
  });

  it("leaves the tile hidden and known, and no Block is used", () => {
    const tiles = grid(0, 5);
    const game = gameOn(kit, tiles);
    clickTile(kit, game, tiles, 0, always);
    expect(tiles[0]).toMatchObject({ revealed: false, saved: true });
    expect(game).toMatchObject({
      blocks: 1,
      squareSaves: 0,
      turn: { knownDepthCharges: 1, depthCharges: 1, hidden: 2, revealed: 0 },
    });
    expect(clickTile(kit, game, tiles, 0, always)).toBe("block");
    expect(game.turn).toMatchObject({ knownDepthCharges: 0, depthCharges: 0 });
  });

  it("does not save from a later click, nor more often than its level", () => {
    const tiles = grid(5, 0, 0);
    const game = gameOn(kit, tiles);
    clickTile(kit, game, tiles, 0, always);
    expect(clickTile(kit, game, tiles, 1, always)).toBe("block");
    const spent = { ...gameOn(kit, tiles), squareSaves: 0 };
    expect(clickTile(kit, spent, tiles, 2, always)).toBe("block");
  });
});

describe("the button that shows a Depth Charge", () => {
  const kit = kitWith({ legalCheatingButton: 20 }, { depthCharges: 9 });

  it("breaks with 20%, 35%, 50%, 65% and then 70%", () => {
    const random = seeded(4);
    const pressed = Array.from({ length: 6 }, () => 0);
    const broke = Array.from({ length: 6 }, () => 0);
    for (let i = 0; i < 50_000; i++) {
      const tiles = grid(0, 0, 0, 0, 0, 0);
      const game = gameOn(kit, tiles);
      for (let n = 0; n < 6 && !game.turn.buttonBroke; n++) {
        clickButton(game, tiles, random);
        pressed[n]!++;
        broke[n]! += game.turn.buttonBroke ? 1 : 0;
      }
    }
    const odds = pressed.map((n, i) => broke[i]! / n);
    for (const [i, expected] of [0.2, 0.35, 0.5, 0.65, 0.7, 0.7].entries()) {
      expect(Math.abs(odds[i]! - expected)).toBeLessThan(0.05);
    }
  });

  it("does nothing when broken, used up or with no Depth Charge hidden", () => {
    const tiles = grid(0, 0, 5);
    const game = gameOn(kit, tiles);
    expect(clickButton(game, tiles, always)).toBe(true);
    expect(game).toMatchObject({
      buttonUses: 19,
      turn: { revealed: 1, depthCharges: 1, buttonBroke: true },
    });
    expect(clickButton(game, tiles, always)).toBe(false);
    expect(
      clickButton({ ...gameOn(kit, tiles), buttonUses: 0 }, tiles, always)
    ).toBe(false);
    const safe = grid(5);
    const none = gameOn(kit, safe);
    expect(clickButton(none, safe, always)).toBe(false);
    expect(none.buttonUses).toBe(20);
  });
});
