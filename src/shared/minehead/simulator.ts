/**
 * Plays whole Minehead games by the rules, from the start or from any state a
 * screen can show (ADR 0074). The same seed and state give the same game.
 *
 * One answer of the planner takes tens of thousands of games, so this is for a
 * worker (ADR 0014).
 */
import { seeded } from "../seeded";
import {
  clickDepthCharge,
  dealSafeTile,
  markGolden,
  pressOnDepthCharge,
  type Random,
} from "./deal";
import {
  type GameKit,
  hit,
  JACKPOT,
  type MineheadGame,
  newTurn,
  revealTile,
  startGame,
} from "./game";

/** How a Turn is played. */
export type PlayRule = {
  /** Attack after this many safe tiles. */
  attackAfter: number;
  /** Go on after that while a Block is left. */
  spendBlock: boolean;
  /** Reveal Golden Tiles before others. If not, they come last. */
  goldenFirst: boolean;
  /** When to use the button that shows a Depth Charge. */
  button: "never" | "always" | "lastLife";
};

/** "golden" and "plain" reveal such a tile, never one that square 166 saved
 *  from; "button" shows a Depth Charge. */
export type Move = "attack" | "golden" | "plain" | "button";

/** What the Play rule does next. It attacks at once when the Hit beats the
 *  Opponent. */
export const nextMove = (
  kit: GameKit,
  game: MineheadGame,
  rule: PlayRule
): Move => moveWith(game, rule, hit(kit, game));

const moveWith = (game: MineheadGame, rule: PlayRule, dealt: number): Move => {
  const { turn } = game;
  if (turn.revealed > 0 && dealt >= game.hp) {
    return "attack";
  }
  if (
    game.buttonUses > 0 &&
    !turn.buttonBroke &&
    turn.depthCharges > 0 &&
    (rule.button === "always" ||
      (rule.button === "lastLife" && game.lives <= 1))
  ) {
    return "button";
  }
  const safe = turn.hidden - turn.depthCharges;
  const plain = turn.hidden - turn.golden - turn.knownDepthCharges;
  const goesOn = rule.spendBlock && game.blocks > 0 && plain + turn.golden > 0;
  if (turn.revealed > 0 && !goesOn) {
    // Without a safe tile an attack costs nothing, whatever the Hit
    if (safe <= 0 || (turn.safe >= rule.attackAfter && dealt > 0)) {
      return "attack";
    }
  }
  const useGolden =
    turn.golden > 0 &&
    (rule.goldenFirst ||
      turn.safe + turn.golden >= rule.attackAfter ||
      // Every plain tile left is a Depth Charge
      safe <= turn.golden);
  return useGolden ? "golden" : "plain";
};

export type SimulatedGame = {
  won: boolean;
  /** What is left of the HP, in base damages: 0 or less when won. */
  hp: number;
  /** The most HP this game would have beaten: at its best moment, the damage
   *  done and the Hit so far. With endless HP one game answers for every HP. */
  beats: number;
  /** Turns, that of the start among them. */
  turns: number;
};

/** Plays a new game to its end, always by the same Play rule.
 *  @param hp - The Opponent's, in base damages. May be `Infinity`. */
export const simulateNewGame = (
  kit: GameKit,
  hp: number,
  rule: PlayRule,
  seed: number
): SimulatedGame => {
  const random = seeded(seed);
  const golden = markGolden(kit, kit.goldenTiles, random);
  return playOut(kit, startGame(kit, hp, golden), rule, random);
};

/** The same from this state on, also in the middle of a Turn. The state is
 *  left as it is. */
export const simulateGame = (
  kit: GameKit,
  start: MineheadGame,
  rule: PlayRule,
  seed: number
): SimulatedGame =>
  playOut(kit, { ...start, turn: { ...start.turn } }, rule, seeded(seed));

const playOut = (
  kit: GameKit,
  game: MineheadGame,
  rule: PlayRule,
  random: Random
): SimulatedGame => {
  // Counted apart from the HP, which may be endless
  let done = 0;
  let beats = 0;
  let turns = 0;
  while (game.hp > 0 && game.lives > 0) {
    if (turns > 0) {
      game.turn = newTurn(kit, markGolden(kit, game.goldenTiles, random));
    }
    turns++;
    for (;;) {
      const dealt = hit(kit, game);
      beats = Math.max(beats, done + dealt);
      const move = moveWith(game, rule, dealt);
      if (move === "attack") {
        game.hp -= dealt;
        done += dealt;
        break;
      }
      if (move === "button") {
        pressOnDepthCharge(game, random, isKnown(game, random));
      } else if (move === "golden") {
        revealSafe(kit, game, true, random);
      } else if (!clickPlain(kit, game, random)) {
        break;
      }
    }
  }
  return { won: game.hp <= 0, hp: game.hp, beats, turns };
};

/** Whether a Depth Charge drawn from the hidden ones is a known one. */
const isKnown = ({ turn }: MineheadGame, random: Random): boolean =>
  turn.knownDepthCharges > 0 &&
  random() * turn.depthCharges < turn.knownDepthCharges;

/** Clicks any tile that is not golden nor a known Depth Charge; false when it
 *  cost a life. */
const clickPlain = (
  kit: GameKit,
  game: MineheadGame,
  random: Random
): boolean => {
  const { turn } = game;
  const unknown = turn.depthCharges - turn.knownDepthCharges;
  const plain = turn.hidden - turn.golden - turn.knownDepthCharges;
  if (random() * plain < unknown) {
    return clickDepthCharge(kit, game, random) !== "life";
  }
  revealSafe(kit, game, false, random);
  return true;
};

/** Reveals a safe tile, and with a Jackpot more of them. */
const revealSafe = (
  kit: GameKit,
  game: MineheadGame,
  golden: boolean,
  random: Random
): void => {
  const { turn } = game;
  turn.clicked = true;
  if (revealDealt(kit, game, golden, random) !== JACKPOT) {
    return;
  }
  for (let n = 0; n < kit.jackpotTiles; n++) {
    const safe = turn.hidden - turn.depthCharges;
    if (safe <= 0) {
      return;
    }
    revealDealt(kit, game, random() * safe < turn.golden, random);
  }
};

const revealDealt = (
  kit: GameKit,
  game: MineheadGame,
  golden: boolean,
  random: Random
): number => {
  const tile = dealSafeTile(kit, game.turn, random);
  const blueCrown = kit.blueCrownOdds > 0 && random() < kit.blueCrownOdds;
  revealTile(game, tile, { blueCrown, golden });
  return tile;
};
