/**
 * The Sushi Station rules and simulator (ADR 0009, #207, #215, #222, #223):
 * one pure copy shared by the Scripts, the Advisor and the optimizer.
 *
 * Not predicted, by design: a Cook (its Tier is read, the Cook bonus is
 * random) and Copper's extra Tier (a 1% roll). Both show up as a
 * disagreement with the Prediction and are re-planned from the read Board.
 *
 * @see docs/game-data/sushi-station.md
 */
import {
  type Board,
  POSITIONS,
  type Sushi,
  type SushiContext,
  sushiAt,
  tierLimit,
  withSushi,
} from "./board";

export type Lift = {
  readonly position: number;
  readonly from: number;
  readonly to: number;
};

export type DragOutcome =
  | {
      readonly kind: "merge";
      readonly board: Board;
      readonly context: SushiContext;
      /** The target's Tier after the Merge. */
      readonly mergedTier: number;
      /** The Wind chain, left to right. */
      readonly lifts: readonly Lift[];
      /** What this Merge adds to the running Combo. */
      readonly comboScore: number;
      readonly endsCombo: false;
    }
  | {
      readonly kind: "move" | "swap";
      readonly board: Board;
      readonly context: SushiContext;
      readonly lifts: readonly [];
      readonly comboScore: 0;
      readonly endsCombo: false;
    }
  | { readonly kind: "refused"; readonly reason: string };

/**
 * One drag from Slot `from` onto Slot `to` with MOVE mode off: onto an equal
 * Tier a Merge, onto an empty Slot a Move, onto a different Tier a Swap.
 */
export const drag = (
  board: Board,
  context: SushiContext,
  from: number,
  to: number
): DragOutcome => {
  const source = sushiAt(board, from);
  const target = sushiAt(board, to);
  const refused = checkDrag(from, to, source, target);
  if (refused !== null) {
    return { kind: "refused", reason: refused };
  }
  const tier = source as number;

  if (target === null || target !== tier) {
    const kind = target === null ? "move" : "swap";
    return {
      kind,
      board: withSushi(
        board,
        new Map<number, Sushi>([
          [from, target as Sushi],
          [to, tier],
        ])
      ),
      context,
      lifts: [],
      comboScore: 0,
      endsCombo: false,
    };
  }

  const mergedTier = Math.min(context.topTier, tier + 1);
  const merged = withSushi(
    board,
    new Map<number, Sushi>([
      [from, null],
      [to, mergedTier],
    ])
  );
  const lifts = windChain(merged, context, to, tier);
  const changes = new Map<number, Sushi>(lifts.map((l) => [l.position, l.to]));
  return {
    kind: "merge",
    board: withSushi(merged, changes),
    context: {
      ...context,
      highestTierEver: Math.max(context.highestTierEver, mergedTier),
    },
    mergedTier,
    lifts,
    comboScore: mergedTier + lifts.reduce((sum, l) => sum + l.to, 0),
    endsCombo: false,
  };
};

const checkDrag = (
  from: number,
  to: number,
  source: Sushi | undefined,
  target: Sushi | undefined
): string | null => {
  if (source === undefined || target === undefined) {
    return "a drag needs a Slot at both ends";
  }
  if (from === to) {
    return "a drag needs two different Slots";
  }
  if (source === null) {
    return "the source Slot is empty";
  }
  if (source === "unreadable" || target === "unreadable") {
    return "an Unreadable Slot is never dragged or dropped on";
  }
  return null;
};

/**
 * The Wind chain on the post-merge Board: walk right from the target in
 * row-major order (wrapping rows); each next sushi lifts one Tier if it is
 * strictly lower than its left neighbour before any lift. Stops at the first
 * sushi not lower, an empty Slot (the source counts), a locked position, an
 * Unreadable sushi, or the Wind cap. Starts only with the Wind owned and the
 * pair's Tier at or below the Tier limit; a Top Tier pair starts none.
 */
const windChain = (
  merged: Board,
  context: SushiContext,
  target: number,
  pairTier: number
): Lift[] => {
  if (
    !context.windOwned ||
    pairTier > tierLimit(context) ||
    pairTier >= context.topTier
  ) {
    return [];
  }
  const lifts: Lift[] = [];
  let left = sushiAt(merged, target) as number;
  for (let at = target + 1; at < POSITIONS; at++) {
    if (lifts.length >= context.windCap) {
      break;
    }
    const sushi = sushiAt(merged, at);
    if (typeof sushi !== "number" || sushi >= left) {
      break;
    }
    lifts.push({
      position: at,
      from: sushi,
      to: Math.min(context.topTier, sushi + 1),
    });
    left = sushi;
  }
  return lifts;
};
