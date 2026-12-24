import { seeded } from "../seeded";
/**
 * When to attack, for a player who plays by hand (#547): the Play rule for each
 * number of lives and share of the HP left, as the planner would choose it at
 * the start of such a Turn. One choice takes tens of milliseconds and this is
 * many: ask a worker (ADR 0014).
 */
import { markGolden } from "./deal";
import { type GameKit, startGame } from "./game";
import { choosePlayRule } from "./play-rule";
import type { PlayRule } from "./simulator";

const HP_LEFT = [1, 0.75, 0.5, 0.25, 0.1];
/** Turns dealt to learn how many Golden Tiles one has. */
const DEALT = 200;

export type HandCell = Pick<PlayRule, "attackAfter" | "goldenFirst">;

export type HandTable = {
  /** The columns: shares of the Opponent's HP. */
  hpLeft: readonly number[];
  /** Most lives first. */
  rows: { lives: number; cells: HandCell[] }[];
  /** Whether to go on past the number while a Block is left; null without
   *  Blocks. */
  block: boolean | null;
  /** When to use the button that shows a Depth Charge; null without one. */
  button: PlayRule["button"] | null;
};

/** @param hp - The Opponent's, in base damages. */
export const handTable = (kit: GameKit, hp: number): HandTable => {
  const golden = usualGolden(kit);
  const start = choosePlayRule(kit, startGame(kit, hp, golden));
  const button = kit.buttonUses > 0 ? start.button : null;
  const ruleAt = (lives: number, share: number): PlayRule => {
    if (lives === kit.lives && share === 1) {
      return start;
    }
    const all = startGame(kit, hp * share, golden);
    const isFirst = lives === kit.lives;
    return choosePlayRule(kit, {
      ...all,
      lives,
      // A Depth Charge takes the Blocks before a life
      blocks: isFirst ? kit.blocks : Number(lives === 1 && kit.overtimeBlock),
      // "always" uses them all up in the first Turns
      buttonUses: isFirst || button !== "always" ? kit.buttonUses : 0,
    });
  };
  return {
    hpLeft: HP_LEFT,
    rows: Array.from({ length: kit.lives }, (_, lost) => {
      const lives = kit.lives - lost;
      return {
        lives,
        cells: HP_LEFT.map((share) => {
          const { attackAfter, goldenFirst } = ruleAt(lives, share);
          return { attackAfter, goldenFirst };
        }),
      };
    }),
    block: kit.blocks > 0 ? start.spendBlock : null,
    button,
  };
};

/** How many Golden Tiles a Turn has on average, one at least: the mark in the
 *  table is about a Turn that has some. */
const usualGolden = (kit: GameKit): number => {
  if (kit.goldenTiles === 0) {
    return 0;
  }
  const random = seeded(1);
  let marked = 0;
  for (let n = 0; n < DEALT; n++) {
    marked += markGolden(kit, kit.goldenTiles, random);
  }
  return Math.max(1, Math.round(marked / DEALT));
};
