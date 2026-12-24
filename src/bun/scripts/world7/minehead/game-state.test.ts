import { describe, expect, test } from "bun:test";
import type { GameKit } from "@/shared/minehead/game";
import type { CountersRead, GridRead, TileRead } from "./game-screen";
import { gameOnScreen, type Unseen } from "./game-state";

const KIT: GameKit = {
  tiles: 28,
  depthCharges: 4,
  lives: 5,
  blocks: 1,
  goldenTiles: 4,
  buttonUses: 1,
  squareSaves: 0,
  overtimeBlock: false,
  numbers: { odds: 1, from: 0, more: 0, highest: 7 },
  hasMinusOne: false,
  multipliers: null,
  additives: null,
  jackpotOdds: 0,
  jackpotShare: 0,
  jackpotTiles: 3,
  blueCrownOdds: 0.05,
  crownMultiplier: 1.51,
  combo: 0.1,
  lastLifeMultiplier: 1,
};

const open = (tile: number | null, blueCrown = false): TileRead => ({
  state: "revealed",
  tile,
  blueCrown,
});
const covered = (golden = false): TileRead => ({ state: "covered", golden });

const grid = (
  tiles: (TileRead | null)[],
  more: Partial<GridRead> = {}
): GridRead => ({
  tiles: [
    ...tiles,
    ...Array.from({ length: 28 - tiles.length }, () => covered()),
  ],
  lives: 4,
  blocks: 1,
  ...more,
});

const COUNTERS: CountersRead = {
  goldenTiles: 3,
  button: { uses: 1, broke: false },
  additive: 0,
  blueCrowns: 2,
  crowns: 1,
  hp: { value: 1_000_000, step: 1 },
};

const UNSEEN: Unseen = {
  baseDamage: 10_000,
  squareSaves: 0,
  knownDepthCharges: 0,
  buttonUses: null,
  buttonPresses: 0,
  clicked: false,
};

describe("the state the rules module takes", () => {
  test("from a Turn in the middle", () => {
    const read = grid([open(5), open(0), open(20), covered(true), open(11)]);
    expect(
      gameOnScreen(KIT, read, COUNTERS, { ...UNSEEN, clicked: true })
    ).toEqual({
      game: {
        hp: 100,
        lives: 4,
        blocks: 1,
        goldenTiles: 3,
        buttonUses: 1,
        squareSaves: 0,
        additive: 0,
        blueCrowns: 2,
        turn: {
          hidden: 24,
          golden: 1,
          depthCharges: 3,
          knownDepthCharges: 0,
          revealed: 4,
          safe: 3,
          // The picture of number 11 says 12
          sum: 17,
          multiplier: 1.2,
          crowns: 1,
          hadJackpot: false,
          buttonPresses: 0,
          buttonBroke: false,
          clicked: true,
        },
      },
    });
  });

  test("the additive bonus is the one shown, not that of the open tiles again", () => {
    const { game } = gameOnScreen(
      KIT,
      grid([open(41)]),
      { ...COUNTERS, additive: 30 },
      UNSEEN
    ) as { game: { additive: number } };
    expect(game.additive).toBe(30);
  });

  test("a tile the Script gave up on counts as open and adds nothing", () => {
    const got = gameOnScreen(
      KIT,
      grid([open(null), open(6)]),
      COUNTERS,
      UNSEEN
    );
    expect(got).toMatchObject({ game: { turn: { safe: 2, sum: 6 } } });
  });

  test("a broken button keeps the uses remembered", () => {
    const broke = { ...COUNTERS, button: { uses: null, broke: true } };
    expect(
      gameOnScreen(KIT, grid([]), broke, { ...UNSEEN, buttonUses: 2 })
    ).toMatchObject({ game: { buttonUses: 2, turn: { buttonBroke: true } } });
    expect(gameOnScreen(KIT, grid([]), broke, UNSEEN)).toEqual({
      unread: ["button uses"],
    });
  });

  test("names everything that could not be read", () => {
    expect(
      gameOnScreen(
        KIT,
        grid([open(5), null], { lives: null, blocks: null }),
        {
          goldenTiles: null,
          button: null,
          additive: null,
          blueCrowns: null,
          crowns: null,
          hp: null,
        },
        UNSEEN
      )
    ).toEqual({
      unread: [
        "tile 2",
        "lives",
        "Blocks",
        "Golden Tiles",
        "button uses",
        "additive bonus",
        "Blue Crowns",
        "crowns",
        "HP",
      ],
    });
  });

  test("no HP on the screen is no state to play from", () => {
    expect(
      gameOnScreen(KIT, grid([]), { ...COUNTERS, hp: "none" }, UNSEEN)
    ).toEqual({ unread: ["HP"] });
  });

  test("more open Depth Charges than there are do not fit", () => {
    const five = Array.from({ length: 5 }, () => open(0));
    expect(gameOnScreen(KIT, grid(five), COUNTERS, UNSEEN)).toEqual({
      unread: ["Depth Charges"],
    });
  });
});
