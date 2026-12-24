/**
 * What is kept of a played Minehead game (ADR 0075): enough to play it again
 * through the rules module and see where a Hit went wrong. No screen and no
 * character in it.
 */
import {
  type GameKit,
  type MineheadGame,
  pressButton,
  revealTile,
  saveFromDepthCharge,
  takeDepthCharge,
} from "./game";
import type { PlayRule } from "./simulator";

/** What one input did, or a tile that a Jackpot opened. `at` is the tile's
 *  place, row by row. */
export type PlayedMove =
  | {
      move: "tile";
      at: number;
      /** null when it could not be read. */
      tile: number | null;
      blueCrown: boolean;
      golden: boolean;
    }
  | {
      move: "depthCharge";
      at: number;
      took: "block" | "life";
      /** Square 166 saved from it before. */
      known: boolean;
    }
  /** Square 166 saved: the tile stays covered. */
  | { move: "saved"; at: number }
  /** `at` is null when the tile it opened was not seen. */
  | { move: "button"; at: number | null; broke: boolean; known: boolean };

/** Plays a move by the rules; the game is changed in place. */
export const applyMove = (
  kit: GameKit,
  game: MineheadGame,
  played: PlayedMove
): void => {
  switch (played.move) {
    case "tile":
      game.turn.clicked = true;
      revealTile(game, played.tile, played);
      return;
    case "depthCharge":
      game.turn.clicked = true;
      takeDepthCharge(kit, game, played.known);
      return;
    case "saved":
      game.turn.clicked = true;
      saveFromDepthCharge(game);
      return;
    case "button":
      pressButton(game, played.broke, played.known);
  }
};

export type PlayedTurn = {
  /** As the Script had it before its first input, HP in base damages. */
  start: MineheadGame;
  /** The last one, when it was chosen anew in the Turn. */
  rule: PlayRule;
  moves: PlayedMove[];
  /** "cut" when the Run ended in it. */
  end: "attack" | "life" | "cut";
  /** Before ATTACK, in HP; `shown` is null when it could not be read. */
  hit: { worked: number; shown: number | null } | null;
  /** By how much the HP fell, seen when the next Turn began. */
  fell: number | null;
  /** After it, in HP; null when it was not read. */
  hp: number | null;
  lives: number;
};

export type PlayedGame = {
  start: number;
  end: number;
  /** By its index from 0. */
  opponent: number;
  kit: GameKit;
  /** What the Hits shown give. */
  baseDamage: number;
  /** HP at the first look. */
  hp: number;
  /** The game stood already when the Script came to it. */
  takenOver: boolean;
  /** At START, 0 to 1; null for a game that was taken over. */
  chance: number | null;
  /** The share of the HP the model expected it to take, 0 to 1, and the
   *  standard deviation from game to game; null as with `chance`. */
  expected: { mean: number; spread: number } | null;
  /** "stands" when the Run ended first. */
  result: "won" | "lost" | "stands" | "unknown";
  /** The Opponent tab said so. */
  confirmed: boolean;
  /** Inputs sent again because nothing showed. */
  sentAgain: number;
  turns: PlayedTurn[];
};

/** The Turn played again by the rules, up to its ATTACK. */
export const replayTurn = (
  kit: GameKit,
  { start, moves }: PlayedTurn
): MineheadGame => {
  const game = { ...start, turn: { ...start.turn } };
  for (const move of moves) {
    applyMove(kit, game, move);
  }
  return game;
};
