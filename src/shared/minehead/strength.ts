/**
 * Strength without base damage: the HP, in base damages, that one Minehead
 * game beats with a chance of 30%. Measured by simulated games with one Play
 * rule for the whole game, and the same seeds for every kit, so that two kits
 * can be compared (ADR 0074).
 */
import type { GameKit } from "./game";
import { ATTACK_AFTER, playRules, race, type Round } from "./race";
import { type PlayRule, simulateNewGame } from "./simulator";

/** How many games the best Play rules play for one Strength. */
export const STRENGTH_GAMES = 2000;

export type Measured = {
  /** In base damages. */
  strength: number;
  /** The best Play rules, the best first. */
  rules: readonly PlayRule[];
  kit: GameKit;
};

/** @param near - A kit much like this one: then only the Play rules near its
 *  best ones are tried. */
export type StrengthMeter = (kit: GameKit, near?: Measured) => Measured;

/** Keeps all it measured: a new one for each plan.
 *  @param search - "full" tries every Play rule, also beside a near kit. */
export const createStrengthMeter = ({
  games = STRENGTH_GAMES,
  search = "short",
}: { games?: number; search?: "short" | "full" } = {}): StrengthMeter => {
  const known = new Map<string, Measured>();
  const last: Round = { games, keep: 4 };
  const all: Round[] = [
    { games: Math.ceil(games / 20), keep: 16 },
    { games: Math.ceil(games / 4), keep: 4 },
    last,
  ];
  return (kit, near) => {
    const key = JSON.stringify(kit);
    const before = known.get(key);
    if (before !== undefined) {
      return before;
    }
    const some =
      near === undefined || search === "full" ? null : rulesNear(kit, near);
    const raced = race(
      some ?? playRules(kit),
      some === null ? all : [last],
      (rule, count) => strengthWith(kit, rule, count)
    );
    const measured: Measured = {
      strength: raced[0]!.score,
      rules: raced.map(({ rule }) => rule),
      kit,
    };
    known.set(key, measured);
    return measured;
  };
};

/** One step of `ATTACK_AFTER` around the near kit's best Play rule, and its
 *  next best. null when this kit has something the other had not: no Play rule
 *  of the other used it. */
const rulesNear = (kit: GameKit, near: Measured): PlayRule[] | null => {
  if (
    canBlock(kit) !== canBlock(near.kit) ||
    kit.goldenTiles > 0 !== near.kit.goldenTiles > 0 ||
    kit.buttonUses > 0 !== near.kit.buttonUses > 0
  ) {
    return null;
  }
  const [best, ...next] = near.rules;
  const rules = playRules(kit).filter(
    (rule) =>
      (isLike(rule, best!) && Math.abs(step(rule) - step(best!)) <= 1) ||
      next
        .slice(0, 2)
        .some((other) => isLike(rule, other) && step(rule) === step(other))
  );
  return rules.length === 0 ? null : rules;
};

const canBlock = ({ blocks, overtimeBlock }: GameKit): boolean =>
  blocks > 0 || overtimeBlock;

const step = ({ attackAfter }: PlayRule): number =>
  ATTACK_AFTER.findIndex((after) => after === attackAfter);

const isLike = (a: PlayRule, b: PlayRule): boolean =>
  a.spendBlock === b.spendBlock &&
  a.goldenFirst === b.goldenFirst &&
  a.button === b.button;

const strengthWith = (kit: GameKit, rule: PlayRule, games: number): number => {
  const beats = new Float64Array(games);
  for (let seed = 0; seed < games; seed++) {
    beats[seed] = simulateNewGame(kit, Infinity, rule, seed).beats;
  }
  beats.sort();
  // The mean over the chances from 40% to 20%: steadier than the one at 30%
  const from = Math.floor(0.6 * games);
  const to = Math.max(from + 1, Math.floor(0.8 * games));
  let sum = 0;
  for (let i = from; i < to; i++) {
    sum += beats[i]!;
  }
  return sum / (to - from);
};
