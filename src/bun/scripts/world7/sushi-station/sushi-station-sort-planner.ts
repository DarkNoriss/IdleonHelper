import { sortDrags } from "@/shared/sushi/sort";
import {
  type CellTier,
  cellToPoint,
  type SortMove,
} from "./sushi-station-board";
import { SUSHI_GRID } from "./sushi-station-constants";

/**
 * The old Scripts' sort: a thin adapter over the shared cycle-decomposition
 * sort (`src/shared/sushi/sort.ts`). It goes with the old Scripts.
 */
export const planSortDrags = (
  board: CellTier[],
  priorityCells: number[]
): SortMove[] => {
  const labels = new Map(board.map((p) => [p.tierNumber, p.tier]));
  return sortDrags(
    board.map((p) => ({ at: p.cell, tier: p.tierNumber })),
    priorityCells
  ).map(({ from, to, tier }) => ({
    from: cellToPoint(from),
    to: cellToPoint(to),
    tier: labels.get(tier)!,
    fromRow: Math.floor(from / SUSHI_GRID.COLUMNS),
    fromCol: from % SUSHI_GRID.COLUMNS,
    toRow: Math.floor(to / SUSHI_GRID.COLUMNS),
    toCol: to % SUSHI_GRID.COLUMNS,
  }));
};
