/**
 * Which Play rule to follow this Turn, and the chance to win (ADR 0074), both
 * by simulated games. The seeds are fixed: the same state gives the same
 * answer.
 *
 * Every answer takes longer than a thread that must answer may compute, so ask
 * a worker (ADR 0014).
 */
import { type GameKit, type MineheadGame, startGame } from "./game";
import { playRules, race, type Round } from "./race";
import {
  type PlayRule,
  type SimulatedGame,
  simulateGame,
  simulateNewGame,
} from "./simulator";

const TURN_ROUNDS: readonly Round[] = [
  { games: 60, keep: 16 },
  { games: 250, keep: 5 },
  { games: 1000, keep: 1 },
];

/** What a lost game counts: next to nothing, and more the closer it came. It
 *  tells Play rules apart when none of them wins a game. */
const closeness = ({ hp }: SimulatedGame, startHp: number): number =>
  0.02 * Math.max(0, 1 - hp / startHp) ** 4;

/**
 * The Play rule that wins most often from this state to the end of the game.
 * Asked at the start of each Turn, or in the middle of one that is taken over.
 */
export const choosePlayRule = (kit: GameKit, game: MineheadGame): PlayRule => {
  const [best] = race(playRules(kit, game), TURN_ROUNDS, (rule, games) => {
    let score = 0;
    for (let seed = 0; seed < games; seed++) {
      const played = simulateGame(kit, game, rule, seed);
      score += played.won ? 1 : closeness(played, game.hp);
    }
    return score / games;
  });
  return best!.rule;
};

const CHANCE_ROUNDS: readonly Round[] = [
  { games: 100, keep: 16 },
  { games: 500, keep: 4 },
  { games: 2000, keep: 1 },
];
const CHANCE_GAMES = 10_000;
/** Other games than those the Play rule was picked by: it is the best of many
 *  there, so its luck would count as skill. */
const CHANCE_SEED = 1_000_000;

export type ChanceToWin = {
  /** Of one game, 0 to 1. A little low: real play chooses anew each Turn. */
  chance: number;
  /** The best against this Opponent for a whole game. */
  rule: PlayRule;
  /** The share of the HP one game takes, 1 when it is won. */
  hpTaken: {
    mean: number;
    /** The standard deviation from game to game. */
    spread: number;
  };
  /** How many simulated games it rests on. */
  games: number;
};

/** @param hp - The Opponent's, in base damages. */
export const chanceToWin = (kit: GameKit, hp: number): ChanceToWin => {
  const start = startGame(kit, hp);
  const [best] = race(playRules(kit, start), CHANCE_ROUNDS, (rule, games) => {
    let score = 0;
    for (let seed = 0; seed < games; seed++) {
      const played = simulateNewGame(kit, hp, rule, seed);
      score += played.won ? 1 : closeness(played, hp);
    }
    return score / games;
  });
  const { rule } = best!;
  let won = 0;
  let sum = 0;
  let squares = 0;
  for (let n = 0; n < CHANCE_GAMES; n++) {
    const played = simulateNewGame(kit, hp, rule, CHANCE_SEED + n);
    // A -1 can make the total less than nothing
    const taken = Math.min(1, Math.max(0, 1 - played.hp / hp));
    won += played.won ? 1 : 0;
    sum += taken;
    squares += taken * taken;
  }
  const mean = sum / CHANCE_GAMES;
  return {
    chance: won / CHANCE_GAMES,
    rule,
    hpTaken: {
      mean,
      spread: Math.sqrt(Math.max(0, squares / CHANCE_GAMES - mean * mean)),
    },
    games: CHANCE_GAMES,
  };
};
