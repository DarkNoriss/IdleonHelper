/**
 * The rules inside a Minehead game: what each tile does, the Hit, lives,
 * Blocks and Blue Crowns. The game's faults are kept as they are; Flags are
 * left out (ADR 0074).
 *
 * All HP and Hits here are in base damages, so nothing changes when base
 * damage does. A `MineheadGame` is changed in place: the simulator plays tens
 * of thousands of games for one answer.
 *
 * @see docs/game-data/minehead.md
 */
import {
  blocks,
  goldenTiles,
  gridSize,
  lives,
  type MineheadAccount,
  upgradeQuantity,
} from "./rules";
import { UPGRADE } from "./tables";

/** The odds of a kind of tile that comes in steps, as multipliers do. */
export type Steps = {
  odds: number;
  /** The lowest step, before a random share of one more. */
  from: number;
  /** The chance of each step further. */
  more: number;
  /** No step further once there. */
  highest: number;
};

/** What stays the same through a Minehead game: all it takes from outside. */
export type GameKit = {
  tiles: number;
  /** In every Turn. */
  depthCharges: number;
  lives: number;
  blocks: number;
  goldenTiles: number;
  buttonUses: number;
  /** How often a game square 166 may save from a Depth Charge. */
  squareSaves: number;
  /** Whether the last life comes with a Block. */
  overtimeBlock: boolean;
  numbers: Steps;
  /** Whether 1 number in 5,000 is a -1. */
  hasMinusOne: boolean;
  /** null without such tiles. */
  multipliers: Steps | null;
  additives: Steps | null;
  /** The chance of each tile to be the Turn's Jackpot, 0 without Jackpots. */
  jackpotOdds: number;
  /** The chance that a Turn is dealt a Jackpot, over its tiles. */
  jackpotShare: number;
  /** How many tiles a Jackpot reveals. */
  jackpotTiles: number;
  blueCrownOdds: number;
  /** What the Hit is multiplied by for each crown completed in its Turn. */
  crownMultiplier: number;
  /** What each revealed tile adds to the Hit, as a share. */
  combo: number;
  lastLifeMultiplier: number;
};

/** What a kit needs beside the upgrades. */
export type OutsideGame = {
  depthCharges: number | null;
  /** The bonus of that Grid square, in percent. */
  square146: number | null;
  /** The level of that Grid square. */
  square166: number | null;
};

/** null when anything it needs is unknown. */
export const gameKit = (
  account: MineheadAccount,
  { depthCharges, square146, square166 }: OutsideGame
): GameKit | null => {
  const grid = gridSize(account);
  const start = {
    lives: lives(account),
    blocks: blocks(account),
    goldenTiles: goldenTiles(account),
  };
  let unknown = false;
  const known = (value: number | null): number => {
    unknown ||= value === null;
    return value ?? 0;
  };
  const quantity = (name: keyof typeof UPGRADE) =>
    known(upgradeQuantity(UPGRADE[name], account));

  const tiles = grid === null ? 0 : grid.columns * grid.rows;
  const numbahs = quantity("bettahNumbahs");
  const multis = quantity("moarMoarMultis");
  const adding = quantity("alwaysAdding");
  const multiplierKinds = quantity("multiplierMadness");
  const additiveKinds = quantity("awesomeAdditives");
  const crowns = quantity("tripleCrownHunter");
  const jackpots = quantity("jackpotTime");
  const jackpotOdds = jackpots === 0 ? 0 : 0.01 * (1 + jackpots / 100);
  const multipliers: Steps | null =
    multiplierKinds > 0
      ? {
          odds: 0.05 + (0.08 * multis) / (multis + 1000),
          from: Math.min(3, multis / 400),
          more:
            0.18 +
            Math.min(0.07, multis / 2000) +
            (0.3 * multis) / (multis + 1200),
          highest: multiplierKinds,
        }
      : null;
  const additives: Steps | null =
    additiveKinds > 0
      ? {
          odds: 0.07 + (0.1 * adding) / (adding + 1000),
          from: Math.min(3, adding / 400),
          more:
            0.14 +
            Math.min(0.06, adding / 2000) +
            (0.25 * adding) / (adding + 1200),
          highest: additiveKinds,
        }
      : null;
  const kit: GameKit = {
    tiles,
    depthCharges: Math.min(tiles, known(depthCharges)),
    lives: known(start.lives),
    blocks: known(start.blocks),
    goldenTiles: known(start.goldenTiles),
    buttonUses: quantity("legalCheatingButton"),
    squareSaves: known(square166),
    overtimeBlock: quantity("clutchOvertimeBlock") >= 1,
    numbers: {
      odds: 1,
      from: Math.min(12, numbahs / 150),
      more:
        0.14 +
        Math.min(0.06, numbahs / 2000) +
        (0.5 * numbahs) / (numbahs + 1500),
      highest: quantity("numbas"),
    },
    hasMinusOne: numbahs > 10,
    multipliers,
    additives,
    jackpotOdds,
    // An additive can take a Jackpot's place, and then another tile may get one
    jackpotShare:
      (1 - (1 - jackpotOdds * (1 - (additives?.odds ?? 0))) ** tiles) / tiles,
    jackpotTiles: 3 + quantity("recordBreakingJackpots"),
    blueCrownOdds:
      crowns === 0 ? 0 : Math.min(0.1, (1 + quantity("crownCraze") / 100) / 15),
    crownMultiplier: 1.5 + crowns / 100,
    combo: (quantity("bigHitCombos") + known(square146)) / 100,
    lastLifeMultiplier: 1 + quantity("finalRoundFury") / 100,
  };
  return grid === null || unknown ? null : kit;
};

/** A Turn as far as it is played. Where a tile lies tells nothing of what it
 *  is, so counts are all there is to know. */
export type Turn = {
  /** Hidden tiles, Depth Charges and Golden Tiles among them. */
  hidden: number;
  /** Golden Tiles still hidden. */
  golden: number;
  /** Depth Charges still hidden. */
  depthCharges: number;
  /** How many of those the player can point at: square 166 saved from them. */
  knownDepthCharges: number;
  /** Every revealed tile, Depth Charges too. */
  revealed: number;
  /** Revealed tiles that were no Depth Charge. */
  safe: number;
  /** The sum of the numbers. */
  sum: number;
  /** All multiplier tiles together. */
  multiplier: number;
  /** Crowns completed in this Turn. */
  crowns: number;
  /** A Jackpot was revealed: a Turn has one at most. */
  hadJackpot: boolean;
  /** Uses of the button that shows a Depth Charge, and whether it broke. */
  buttonPresses: number;
  buttonBroke: boolean;
  /** Whether a tile was clicked: square 166 saves the first click only. */
  clicked: boolean;
};

/** A Minehead game at any moment. The screen shows all of it, but for the saves
 *  of square 166. */
export type MineheadGame = {
  /** The Opponent's, in base damages. */
  hp: number;
  lives: number;
  blocks: number;
  /** Those that can still be used in this game. */
  goldenTiles: number;
  buttonUses: number;
  /** Saves of square 166 left. */
  squareSaves: number;
  /** The additive bonus in percent. It lasts the whole game. */
  additive: number;
  /** Towards the next crown, 0 to 2. They last the whole game too. */
  blueCrowns: number;
  turn: Turn;
};

/** @param golden - How many Golden Tiles the Turn has marked. */
export const newTurn = (kit: GameKit, golden: number): Turn => ({
  hidden: kit.tiles,
  golden,
  depthCharges: kit.depthCharges,
  knownDepthCharges: 0,
  revealed: 0,
  safe: 0,
  sum: 0,
  multiplier: 1,
  crowns: 0,
  hadJackpot: false,
  buttonPresses: 0,
  buttonBroke: false,
  clicked: false,
});

/** @param hp - The Opponent's, in base damages.
 *  @param golden - How many Golden Tiles the first Turn has marked. */
export const startGame = (
  kit: GameKit,
  hp: number,
  golden = 0
): MineheadGame => ({
  hp,
  lives: kit.lives,
  blocks: kit.blocks,
  goldenTiles: kit.goldenTiles,
  buttonUses: kit.buttonUses,
  squareSaves: kit.squareSaves,
  additive: 0,
  blueCrowns: 0,
  turn: newTurn(kit, golden),
});

/** The Hit so far, in base damages. */
export const hit = (kit: GameKit, { turn, additive, lives }: MineheadGame) =>
  turn.sum *
  turn.multiplier *
  (1 + additive / 100) *
  (1 + turn.revealed * kit.combo) *
  (turn.crowns === 0 ? 1 : kit.crownMultiplier ** turn.crowns) *
  (lives <= 1 ? kit.lastLifeMultiplier : 1);

/** Tiles by the number of the game's picture of them. */
export const DEPTH_CHARGE = 0;
export const MINUS_ONE = 19;
export const FIRST_MULTIPLIER = 20;
export const JACKPOT = 30;
export const FIRST_ADDITIVE = 40;

/** The last one says x8 and does nothing. */
const MULTIPLIERS = [1.2, 1.4, 1.6, 2, 3, 4, 5, 6, 7, 1];
const ADDITIVES = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000];

/**
 * A tile that is no Depth Charge is revealed.
 * @param tile - Its number, null when it could not be read: it counts as
 *   revealed and adds nothing.
 */
export const revealTile = (
  game: MineheadGame,
  tile: number | null,
  { blueCrown, golden }: { blueCrown: boolean; golden: boolean }
): void => {
  const { turn } = game;
  turn.hidden--;
  turn.revealed++;
  turn.safe++;
  if (golden) {
    turn.golden--;
    game.goldenTiles--;
  }
  if (blueCrown && ++game.blueCrowns >= 3) {
    game.blueCrowns = 0;
    turn.crowns++;
  }
  if (tile === null) {
    return;
  }
  if (tile < FIRST_MULTIPLIER) {
    turn.sum += numberOf(tile);
  } else if (tile < JACKPOT) {
    turn.multiplier *= MULTIPLIERS[tile - FIRST_MULTIPLIER]!;
  } else if (tile === JACKPOT) {
    turn.hadJackpot = true;
  } else {
    game.additive += ADDITIVES[tile - FIRST_ADDITIVE]!;
  }
};

/** There is no tile of 10: from there on each adds one more than its place. */
const numberOf = (tile: number): number => {
  if (tile === MINUS_ONE) {
    return -1;
  }
  return tile < 10 ? tile : tile + 1;
};

/** Whether square 166 may save from the next click: only a Turn's first. */
export const squareMaySave = ({ squareSaves, turn }: MineheadGame): boolean =>
  squareSaves > 0 && !turn.clicked;

/** Square 166 saved: the Depth Charge stays hidden, but now it is known. */
export const saveFromDepthCharge = (game: MineheadGame): void => {
  game.squareSaves--;
  game.turn.knownDepthCharges++;
};

/** A clicked Depth Charge that square 166 did not save from. It takes a Block,
 *  or a life and the Turn with it.
 *  @param known - Whether it is one that square 166 saved from before. */
export const takeDepthCharge = (
  kit: GameKit,
  game: MineheadGame,
  known = false
): "block" | "life" => {
  revealDepthCharge(game.turn, known);
  if (game.blocks > 0) {
    game.blocks--;
    return "block";
  }
  game.lives--;
  if (game.lives === 1 && kit.overtimeBlock) {
    game.blocks = 1;
  }
  return "life";
};

/** The button shows a Depth Charge.
 *  @param broke - Whether it broke for the rest of the Turn.
 *  @param known - As with `takeDepthCharge`. */
export const pressButton = (
  game: MineheadGame,
  broke: boolean,
  known = false
): void => {
  revealDepthCharge(game.turn, known);
  game.buttonUses--;
  game.turn.buttonPresses++;
  game.turn.buttonBroke = broke;
};

const revealDepthCharge = (turn: Turn, known: boolean): void => {
  if (known) {
    turn.knownDepthCharges--;
  }
  turn.hidden--;
  turn.depthCharges--;
  turn.revealed++;
};

/** The Hit comes off the HP. The next Turn is the caller's to deal. */
export const attack = (kit: GameKit, game: MineheadGame): void => {
  game.hp -= hit(kit, game);
};
