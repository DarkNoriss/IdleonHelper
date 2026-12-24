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
  type Position,
  POSITIONS,
  type Sushi,
  type SushiContext,
  sushiAt,
  tierLimit,
  TOP_TIER,
  withSushi,
} from "./board";

export type Lift = {
  readonly position: number;
  readonly from: number;
  readonly to: number;
};

/**
 * A sushi of a new Tier put on a Slot (ADR 0013): it gives Knowledge EXP to
 * `tier` (1-based), more in a Lithium column, so its position counts.
 */
export type Creation = {
  readonly tier: number;
  readonly position: number;
};

/** A Cook as read: one Creation of the Tier read on the Slot cooked into. */
export const cookCreation = (position: number, tier: number): Creation => ({
  tier,
  position,
});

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
      /** The target, then each Wind lift. */
      readonly creations: readonly Creation[];
      readonly endsCombo: false;
    }
  | {
      readonly kind: "move" | "swap";
      readonly board: Board;
      readonly context: SushiContext;
      readonly lifts: readonly [];
      readonly comboScore: 0;
      readonly creations: readonly [];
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
  // The planner's beam drags tens of thousands of times a plan, so a drag
  // copies the Board once and writes only to that copy (#392).
  const positions = board.positions.slice();
  const dragged: Board = { fires: board.fires, positions };

  if (target === null || target !== tier) {
    const kind = target === null ? "move" : "swap";
    setSushi(positions, from, target as Sushi);
    setSushi(positions, to, tier);
    return {
      kind,
      board: dragged,
      context,
      lifts: [],
      comboScore: 0,
      creations: [],
      endsCombo: false,
    };
  }

  const mergedTier = Math.min(context.topTier, tier + 1);
  setSushi(positions, from, null);
  setSushi(positions, to, mergedTier);
  const lifts = windChain(dragged, context, to, tier);
  for (const lift of lifts) {
    setSushi(positions, lift.position, lift.to);
  }
  return {
    kind: "merge",
    board: dragged,
    context: {
      ...context,
      highestTierEver: Math.max(context.highestTierEver, mergedTier),
    },
    mergedTier,
    lifts,
    comboScore: mergedTier + lifts.reduce((sum, l) => sum + l.to, 0),
    creations: [
      { tier: mergedTier, position: to },
      ...lifts.map((l) => ({ tier: l.to, position: l.position })),
    ],
    endsCombo: false,
  };
};

/** Puts `sushi` on a Slot of a Board copy not yet handed out; a locked position stays. */
const setSushi = (positions: Position[], at: number, sushi: Sushi): void => {
  const p = positions[at];
  if (p?.kind === "slot") {
    positions[at] = { kind: "slot", plate: p.plate, sushi };
  }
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

/** The bucks multi the best Combo ever gives (#222, game code). */
export const comboMulti = (best: number): number => {
  const over = Math.max(0, best - 1500);
  return 1 + Math.min(10, best ** 0.3) + (90 * over) / (20000 + over);
};

/** Discovered Tiers past which Salt's cut-off stops rising (`MaxTier - 10`). */
export const SALT_UNIQUE_CAP = 53;

export type SaltLift = Lift & { readonly chance: number };

export type SaltPrediction = {
  /** The Board with the certain lifts applied; the others are left as they are. */
  readonly board: Board;
  /** Every sushi Salt may lift, with its chance, in position order. */
  readonly lifts: readonly SaltLift[];
  /** Expected score of Salt's own Combo: each lift's new Tier times its chance. */
  readonly expectedComboScore: number;
  /** Each lift as a Creation with its chance. */
  readonly creations: readonly (Creation & { readonly chance: number })[];
  /** Salt is one Combo of its own: it ends a running Combo. */
  readonly endsCombo: true;
};

/**
 * One Salt Shaker (#222): each sushi lifts one Tier with chance
 * `0.5^max(0, t - (min(UniqueSushi, 53) - 8))` (0-based `t`), capped at the
 * Top Tier, with no Wind chain. An expected-value Prediction: the Board is
 * read after. An Unreadable sushi is left as it is.
 */
export const salt = (board: Board, uniqueSushi: number): SaltPrediction => {
  const cutoff = Math.min(uniqueSushi, SALT_UNIQUE_CAP) - 8;
  const lifts: SaltLift[] = [];
  board.positions.forEach((p, at) => {
    if (p.kind !== "slot" || typeof p.sushi !== "number") {
      return;
    }
    const t = p.sushi - 1;
    lifts.push({
      position: at,
      from: p.sushi,
      to: Math.min(TOP_TIER, p.sushi + 1),
      chance: 0.5 ** Math.max(0, t - cutoff),
    });
  });
  const certain = new Map<number, Sushi>(
    lifts.filter((l) => l.chance === 1).map((l) => [l.position, l.to])
  );
  return {
    board: withSushi(board, certain),
    lifts,
    expectedComboScore: lifts.reduce((sum, l) => sum + l.chance * l.to, 0),
    creations: lifts.map((l) => ({
      tier: l.to,
      position: l.position,
      chance: l.chance,
    })),
    endsCombo: true,
  };
};

export type SlotMoveOutcome =
  | { readonly kind: "swap" | "move"; readonly board: Board }
  | { readonly kind: "refused"; readonly reason: string };

/**
 * One drag in MOVE mode (#218): an empty Slot onto another empty Slot swaps
 * them; onto a locked position it moves there and locks its old position.
 * The Plate moves with the Slot. A Slot holding a sushi never moves.
 */
export const slotMove = (
  board: Board,
  from: number,
  to: number
): SlotMoveOutcome => {
  const source = board.positions[from];
  const target = board.positions[to];
  if (source === undefined || target === undefined || from === to) {
    return { kind: "refused", reason: "a Slot move needs two positions" };
  }
  if (source.kind !== "slot") {
    return { kind: "refused", reason: "a locked position does not move" };
  }
  if (
    source.sushi !== null ||
    (target.kind === "slot" && target.sushi !== null)
  ) {
    return { kind: "refused", reason: "a Slot holding a sushi never moves" };
  }
  const positions = [...board.positions];
  positions[from] = target;
  positions[to] = source;
  return {
    kind: target.kind === "locked" ? "move" : "swap",
    board: { fires: board.fires, positions },
  };
};
