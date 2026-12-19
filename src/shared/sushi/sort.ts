/**
 * Sort (the `park` drags, #215): descending by Tier over the owned Slots in
 * row-major order, with Moves and Swaps only. The cycle-decomposition planner
 * emits the fewest drags; every drag is checked through the simulator, which
 * refuses one onto an equal Tier, so a sort never merges.
 */
import { type Board, type SushiContext } from "./board";
import { drag, type DragOutcome } from "./rules";

/** A sushi at a position, for the sort core. */
export type SortPiece = { readonly at: number; readonly tier: number };

/** One sort drag: the piece of `tier` at `from` goes onto `to`. */
export type SortDrag = {
  readonly from: number;
  readonly to: number;
  readonly tier: number;
};

// A misplaced piece that sits on a slot wanting a different tier. These are
// the only cells that can take part in a cycle: every cell in a cycle is both
// a source (its piece must leave) and a target (its slot wants another tier).
type DualCell = { cell: number; want: number; have: number };

// Shortest directed cycle in the tier multigraph spanned by the remaining dual
// cells. Nodes are tier values; an edge want -> have exists when some dual cell
// wants `want` and holds `have`. Returns the tier sequence [t0, t1, ..., tk-1]
// of a minimal closed walk (t0 -> t1 -> ... -> tk-1 -> t0), or null when the
// graph is acyclic. Shortest-first keeps cycles small, which maximizes their
// count and therefore minimizes drags (drags = misplaced - cycles).
const findShortestTierCycle = (duals: DualCell[]): number[] | null => {
  const adjacency = new Map<number, Set<number>>();
  for (const dual of duals) {
    const targets = adjacency.get(dual.want);
    if (targets) {
      targets.add(dual.have);
    } else {
      adjacency.set(dual.want, new Set([dual.have]));
    }
  }

  let best: number[] | null = null;
  for (const start of adjacency.keys()) {
    const prev = new Map<number, number>();
    const queue: number[] = [start];
    const seen = new Set<number>([start]);
    while (queue.length > 0) {
      const node = queue.shift()!;
      const neighbors = adjacency.get(node);
      if (!neighbors) {
        continue;
      }
      if (neighbors.has(start)) {
        const path: number[] = [node];
        let cursor = node;
        while (cursor !== start) {
          cursor = prev.get(cursor)!;
          path.push(cursor);
        }
        path.reverse();
        if (best === null || path.length < best.length) {
          best = path;
        }
        break;
      }
      for (const neighbor of neighbors) {
        if (!seen.has(neighbor)) {
          seen.add(neighbor);
          prev.set(neighbor, node);
          queue.push(neighbor);
        }
      }
    }
  }
  return best;
};

// Greedily peel off the shortest tier cycle, realize it with concrete cells,
// and record each piece's target slot. Same-tier pieces are interchangeable,
// so the cell chosen for a given want -> have edge is arbitrary. Returns the
// set of cells consumed by cycles (both sources and targets) so the chain pass
// can skip them.
const assignCycles = (
  duals: DualCell[],
  pieceTarget: Map<number, number>
): Set<number> => {
  const used = new Set<number>();
  // Index dual cells by their want -> have edge for O(1) realization.
  const byEdge = new Map<string, number[]>();
  for (const dual of duals) {
    const key = `${dual.want}->${dual.have}`;
    const list = byEdge.get(key);
    if (list) {
      list.push(dual.cell);
    } else {
      byEdge.set(key, [dual.cell]);
    }
  }
  const wantOf = new Map<number, number>();
  for (const dual of duals) {
    wantOf.set(dual.cell, dual.want);
  }

  let remaining = duals;
  while (remaining.length > 0) {
    const tierCycle = findShortestTierCycle(remaining);
    if (tierCycle === null) {
      break;
    }
    const cycleCells: number[] = [];
    for (let i = 0; i < tierCycle.length; i++) {
      const want = tierCycle[i]!;
      const have = tierCycle[(i + 1) % tierCycle.length]!;
      const cell = byEdge.get(`${want}->${have}`)!.pop()!;
      cycleCells.push(cell);
      used.add(cell);
    }
    // piece(cycleCells[i]) has tier have(i) = want(i+1), so it lands on the
    // next cell's slot.
    for (let i = 0; i < cycleCells.length; i++) {
      const from = cycleCells[i]!;
      const to = cycleCells[(i + 1) % cycleCells.length]!;
      pieceTarget.set(from, to);
    }
    remaining = remaining.filter((dual) => !used.has(dual.cell));
  }
  return used;
};

// Cycle-decomposition sort planner. Emits the minimum number of drags
// (M - C, where M = misplaced pieces, C = number of pure cycles) for an
// assignment chosen to maximize C. Duplicate tiers make the per-tier
// assignment a free choice; picking it to maximize cycles is what keeps the
// drag count minimal.
//
// Same-tier merge guarantee: adjacent pieces in any misplacement cycle or
// chain always have different tiers, because P_i has tier wanted(S_{i+1})
// while P_{i+1} sits at S_{i+1} misplaced (tier != wanted(S_{i+1})). So
// chained swaps and the final move into an empty target can never trigger
// an in-game merge.
export const sortDrags = (
  board: readonly SortPiece[],
  priorityCells: readonly number[]
): SortDrag[] => {
  if (board.length === 0) {
    return [];
  }

  // 1. Each priority slot wants the i-th piece in tier-desc order.
  const sortedDesc = [...board].sort((a, b) => b.tier - a.tier);
  const slotWanted = new Map<number, number>();
  for (let i = 0; i < sortedDesc.length; i++) {
    const slot = priorityCells[i];
    if (slot === undefined) {
      break;
    }
    slotWanted.set(slot, sortedDesc[i]!.tier);
  }

  // 2. Pieces already at a correct-tier slot are fixed; they never move.
  const cellToPiece = new Map<number, SortPiece>();
  for (const piece of board) {
    cellToPiece.set(piece.at, piece);
  }
  const fixedCells = new Set<number>();
  for (const piece of board) {
    if (slotWanted.get(piece.at) === piece.tier) {
      fixedCells.add(piece.at);
    }
  }

  // 3a. Cycle assignment first: dual cells (misplaced piece on a slot wanting
  // another tier) are the only cells that can form cycles. Assign them to
  // maximize the cycle count, which minimizes drags.
  const pieceTarget = new Map<number, number>();
  const duals: DualCell[] = [];
  for (const piece of board) {
    if (fixedCells.has(piece.at)) {
      continue;
    }
    const want = slotWanted.get(piece.at);
    if (want !== undefined) {
      duals.push({ cell: piece.at, want, have: piece.tier });
    }
  }
  const cycleCells = assignCycles(duals, pieceTarget);

  // 3b. Chain assignment for everything left: misplaced pieces not consumed by
  // a cycle (pure sources + leftover duals) routed to unfilled slots not
  // already targeted (pure empty targets + leftover duals). After cycle
  // peeling no cycles remain here, so any per-tier bijection yields only
  // chains, all of equal drag cost.
  const misplacedByTier = new Map<number, number[]>();
  for (const piece of board) {
    if (fixedCells.has(piece.at) || cycleCells.has(piece.at)) {
      continue;
    }
    const list = misplacedByTier.get(piece.tier);
    if (list) {
      list.push(piece.at);
    } else {
      misplacedByTier.set(piece.tier, [piece.at]);
    }
  }
  const unfilledByTier = new Map<number, number[]>();
  for (const [slot, wantedTier] of slotWanted) {
    if (fixedCells.has(slot) || cycleCells.has(slot)) {
      continue;
    }
    const list = unfilledByTier.get(wantedTier);
    if (list) {
      list.push(slot);
    } else {
      unfilledByTier.set(wantedTier, [slot]);
    }
  }
  for (const [tier, sources] of misplacedByTier) {
    const targets = unfilledByTier.get(tier) ?? [];
    for (let i = 0; i < sources.length; i++) {
      const target = targets[i];
      if (target === undefined) {
        continue;
      }
      pieceTarget.set(sources[i]!, target);
    }
  }
  if (pieceTarget.size === 0) {
    return [];
  }

  // 4. Decompose graph into chains then cycles, emit drags.
  const sourceCells = new Set(pieceTarget.keys());
  const targetCells = new Set(pieceTarget.values());
  const moves: SortDrag[] = [];
  const visited = new Set<number>();

  // Chains: start at a source that is not anyone's target. Walk forward
  // until the next cell is not a source (empty target = chain end).
  // Forward emit keeps the source cell at chainNodes[0]; the carried
  // piece's tier is the original piece at chainNodes[i-1].
  for (const start of sourceCells) {
    if (visited.has(start) || targetCells.has(start)) {
      continue;
    }
    const chainNodes: number[] = [start];
    visited.add(start);
    let curr = start;
    while (pieceTarget.has(curr)) {
      const next = pieceTarget.get(curr)!;
      chainNodes.push(next);
      if (!sourceCells.has(next)) {
        break;
      }
      visited.add(next);
      curr = next;
    }
    for (let i = 1; i < chainNodes.length; i++) {
      const carried = cellToPiece.get(chainNodes[i - 1]!);
      if (carried === undefined) {
        continue;
      }
      moves.push({
        from: chainNodes[0]!,
        to: chainNodes[i]!,
        tier: carried.tier,
      });
    }
  }

  // Cycles: remaining unvisited source cells form pure cycles. Walk until
  // we return to start. Same forward-emit pattern: source cell stays at
  // cycleNodes[0]; emit k-1 drags for a k-cycle.
  for (const start of sourceCells) {
    if (visited.has(start)) {
      continue;
    }
    const cycleNodes: number[] = [start];
    visited.add(start);
    let curr = pieceTarget.get(start)!;
    while (curr !== start) {
      cycleNodes.push(curr);
      visited.add(curr);
      curr = pieceTarget.get(curr)!;
    }
    for (let i = 1; i < cycleNodes.length; i++) {
      const carried = cellToPiece.get(cycleNodes[i - 1]!);
      if (carried === undefined) {
        continue;
      }
      moves.push({
        from: cycleNodes[0]!,
        to: cycleNodes[i]!,
        tier: carried.tier,
      });
    }
  }

  return moves;
};

/** One sort drag on the simulator: a Move or a Swap; onto an equal Tier, refused. */
export const sortDrag = (
  board: Board,
  context: SushiContext,
  from: number,
  to: number
): DragOutcome => {
  const outcome = drag(board, context, from, to);
  return outcome.kind === "merge"
    ? { kind: "refused", reason: "a sort drag onto an equal Tier would Merge" }
    : outcome;
};

export type SortStep = {
  readonly kind: "move" | "swap";
  readonly from: number;
  readonly to: number;
  /** The Board the rules say this step leaves. */
  readonly prediction: Board;
};

/**
 * The sort plan for a Board: descending by Tier over its owned Slots in
 * row-major order. An Unreadable Slot is neither moved nor filled; the sort
 * runs over the other Slots. Throws if the simulator refuses a drag (a bug in
 * the sort, never a Merge on screen).
 */
export const planSort = (board: Board, context: SushiContext): SortStep[] => {
  const order: number[] = [];
  board.positions.forEach((p, at) => {
    if (p.kind === "slot" && p.sushi !== "unreadable") {
      order.push(at);
    }
  });
  return planPark(board, context, order);
};

/**
 * The Moves and Swaps that put the sushi descending by Tier over `order`:
 * the i-th Slot of `order` gets the i-th highest sushi, the Slots past the
 * sushi are left empty. Every readable sushi must sit on a Slot of `order`
 * (an Unreadable Slot is never in it). Throws if the simulator refuses a
 * drag (a bug in the sort, never a Merge on screen).
 */
export const planPark = (
  board: Board,
  context: SushiContext,
  order: readonly number[]
): SortStep[] => {
  const pieces: SortPiece[] = [];
  for (const at of order) {
    const p = board.positions[at];
    if (p?.kind === "slot" && typeof p.sushi === "number") {
      pieces.push({ at, tier: p.sushi });
    }
  }
  const steps: SortStep[] = [];
  let current = board;
  for (const { from, to } of sortDrags(pieces, order)) {
    const outcome = sortDrag(current, context, from, to);
    if (outcome.kind !== "move" && outcome.kind !== "swap") {
      throw new Error(
        `sort drag ${from} -> ${to} refused: ${outcome.kind === "refused" ? outcome.reason : outcome.kind}`
      );
    }
    steps.push({ kind: outcome.kind, from, to, prediction: outcome.board });
    current = outcome.board;
  }
  return steps;
};
