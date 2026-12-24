/**
 * How a planner finds the best Play rule by simulated games: all that make
 * sense play a few, and only the best go on to play more.
 */
import type { GameKit, MineheadGame } from "./game";
import type { PlayRule } from "./simulator";

/** The numbers of safe tiles to attack after that are tried. */
const ATTACK_AFTER = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20, 24, 32];

/** Where they stop short of the last safe tile, revealing every one is tried
 *  too: on a large grid that can be the best by far. */
const attackAfters = (safe: number): number[] => {
  const numbers = ATTACK_AFTER.filter((after) => after <= safe);
  return safe > numbers.at(-1)! + 1 ? [...numbers, safe] : numbers;
};

/** How far up this number stands among those that are tried. */
export const attackStep = ({ attackAfter }: PlayRule): number =>
  ATTACK_AFTER.filter((after) => after < attackAfter).length;

/** What a game has left that a Play rule can use. */
type Means = Pick<MineheadGame, "blocks" | "goldenTiles" | "buttonUses">;

/** Every Play rule that plays differently with what is left. */
export const playRules = (
  kit: GameKit,
  { blocks, goldenTiles, buttonUses }: Means = kit
): PlayRule[] => {
  const safe = Math.max(1, kit.tiles - kit.depthCharges);
  const spendBlock = blocks > 0 || kit.overtimeBlock ? [false, true] : [false];
  const goldenFirst = goldenTiles > 0 ? [false, true] : [false];
  const button =
    buttonUses > 0
      ? (["never", "always", "lastLife"] as const)
      : (["never"] as const);
  return attackAfters(safe).flatMap((attackAfter) =>
    spendBlock.flatMap((spend) =>
      goldenFirst.flatMap((golden) =>
        button.map((use) => ({
          attackAfter,
          spendBlock: spend,
          goldenFirst: golden,
          button: use,
        }))
      )
    )
  );
};

export type Round = {
  /** How many games each Play rule plays. */
  games: number;
  /** How many Play rules go on. */
  keep: number;
};

export type Raced = { rule: PlayRule; score: number };

/** The Play rules left after the last round, the best first. Of two that are
 *  equal the one named first wins, so the answer never changes. */
export const race = (
  rules: readonly PlayRule[],
  rounds: readonly Round[],
  score: (rule: PlayRule, games: number) => number
): Raced[] => {
  let field = rules.map((rule) => ({ rule, score: 0 }));
  for (const { games, keep } of rounds) {
    field = field
      .map(({ rule }) => ({ rule, score: score(rule, games) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, keep);
  }
  return field;
};
