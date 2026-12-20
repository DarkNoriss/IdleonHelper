/**
 * The Arrangement (#272, ADR 0018): where the sushi sit for the length of one
 * Burst. Under a Fill hold, right before the first Burst on the full Board,
 * Auto Swaps the Board into the layout whose forecast Burst is best: as it
 * is, descending along the Wind chain's path, or sawtooth.
 *
 * The Wind's path is the owned Slots row-major: a chain wraps from column 14
 * into the next row's column 0.
 */
import type { Board, SushiContext } from "./board";
import { planPark, type SortStep } from "./sort";

/** The Arrangements Auto forecasts, "as it is" first. */
export type ArrangementKind = "as it is" | "descending" | "sawtooth";

/** One staircase over the whole Board: every sushi descending by Tier. */
export const descending = (tiers: readonly number[]): number[] =>
  [...tiers].sort((a, b) => b - a);

/**
 * Strictly descending runs, each taking one sushi of every Tier left,
 * highest run first: many short staircases instead of one long one.
 */
export const sawtooth = (tiers: readonly number[]): number[] => {
  const left = new Map<number, number>();
  for (const t of tiers) {
    left.set(t, (left.get(t) ?? 0) + 1);
  }
  const keys = [...left.keys()].sort((a, b) => b - a);
  const out: number[] = [];
  while (out.length < tiers.length) {
    for (const k of keys) {
      const n = left.get(k)!;
      if (n > 0) {
        out.push(k);
        left.set(k, n - 1);
      }
    }
  }
  return out;
};

/** Owned Slots holding a readable sushi, in the Wind's order. */
const filledSlots = (board: Board): number[] =>
  board.positions.flatMap((p, at) =>
    p.kind === "slot" && typeof p.sushi === "number" ? [at] : []
  );

const LAYOUT: Record<
  Exclude<ArrangementKind, "as it is">,
  (tiers: readonly number[]) => number[]
> = {
  descending,
  sawtooth,
};

/**
 * The Swaps that put the Board into an Arrangement, through the park sort:
 * an order whose i-th Slot wants the i-th highest Tier. Unreadable Slots and
 * locked positions are never in it, so they are left alone; on a full Board
 * every drag is a Swap, and the sort never Merges.
 */
export const arrangementSteps = (
  board: Board,
  context: SushiContext,
  kind: ArrangementKind
): SortStep[] => {
  if (kind === "as it is") {
    return [];
  }
  const slots = filledSlots(board);
  const tiers = slots.map((at) => {
    const p = board.positions[at];
    return p?.kind === "slot" && typeof p.sushi === "number" ? p.sushi : 0;
  });
  const want = LAYOUT[kind](tiers);
  const order = slots
    .map((at, i) => ({ at, tier: want[i]!, i }))
    .sort((x, y) => y.tier - x.tier || x.i - y.i)
    .map((x) => x.at);
  return planPark(board, context, order);
};
