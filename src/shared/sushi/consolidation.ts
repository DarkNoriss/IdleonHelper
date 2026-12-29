/**
 * The Consolidation (#275, ADR 0019): right after a held Burst, the Cook Script Merges
 * every pair of Stranded sushi (above the Tier limit, below the Top Tier),
 * lowest Tier first, its two leftmost sushi (the right one onto the left
 * one), searching again after each Merge: a new highest Tier raises the
 * limit. No Wind chain starts above the limit, so each is a plain Merge.
 * Unreadable Slots are left alone; a Top Tier pair is never Merged (#223).
 *
 * @see docs/research/sushi-sawtooth-early-274 (`consolidate`)
 */
import { type Board, type SushiContext, tierLimit } from "./board";
import type { PlanStep } from "./planner";
import { drag } from "./rules";

export type ConsolidationStep = Omit<PlanStep, "gapMs"> & {
  readonly kind: "merge";
};

export type Consolidation = {
  /** The Merges in order, each with the Board and context it leaves. */
  readonly steps: readonly ConsolidationStep[];
  /** Slots the Merges free: one each. */
  readonly freed: number;
  readonly limitBefore: number;
  readonly limitAfter: number;
};

/** The two leftmost sushi of the lowest Stranded Tier with two, or null. */
const nextPair = (
  board: Board,
  context: SushiContext
): readonly [number, number] | null => {
  const limit = tierLimit(context);
  const byTier = new Map<number, number[]>();
  board.positions.forEach((p, at) => {
    if (
      p.kind === "slot" &&
      typeof p.sushi === "number" &&
      p.sushi > limit &&
      p.sushi < context.topTier
    ) {
      byTier.set(p.sushi, [...(byTier.get(p.sushi) ?? []), at]);
    }
  });
  const tier = [...byTier.keys()]
    .sort((a, b) => a - b)
    .find((t) => byTier.get(t)!.length >= 2);
  if (tier === undefined) {
    return null;
  }
  const [left, right] = byTier.get(tier)!;
  return [right!, left!];
};

/** The Merges of a Consolidation on `board`; none when nothing is Stranded in pairs. */
export const consolidation = (
  board: Board,
  context: SushiContext
): Consolidation => {
  const steps: ConsolidationStep[] = [];
  let current = board;
  let ctx = context;
  for (let pair = nextPair(current, ctx); pair !== null;) {
    const [from, to] = pair;
    const outcome = drag(current, ctx, from, to);
    if (outcome.kind !== "merge") {
      throw new Error(
        `consolidation drag ${from} -> ${to} is not a Merge: ${outcome.kind}`
      );
    }
    steps.push({
      kind: "merge",
      from,
      to,
      lifts: outcome.lifts,
      comboScore: outcome.comboScore,
      creations: outcome.creations,
      prediction: outcome.board,
      context: outcome.context,
    });
    current = outcome.board;
    ctx = outcome.context;
    pair = nextPair(current, ctx);
  }
  return {
    steps,
    freed: steps.length,
    limitBefore: tierLimit(context),
    limitAfter: tierLimit(ctx),
  };
};
