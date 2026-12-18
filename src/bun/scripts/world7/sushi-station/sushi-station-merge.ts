import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import {
  buildBoardFromResults,
  cellToPoint,
  isBoardSorted,
} from "./sushi-station-board";
import {
  buildSushiRegions,
  countEmptyCells,
  getPriorityCells,
  SUSHI_CLICK_OPTIONS,
  SUSHI_COOK,
  SUSHI_DRAG_OPTIONS,
  SUSHI_GRID,
  SUSHI_TEMPLATES,
} from "./sushi-station-constants";
import {
  activateSushiTab,
  calibrateAvailableCells,
  ensureTiersVisible,
  readSushiCells,
} from "./sushi-station-game";
import { planSortDrags } from "./sushi-station-sort-planner";

const log = (msg: string): void => logger.log(`sushi-station-merge - ${msg}`);

export default defineScript<[boolean]>({
  id: "world7.sushiStation.sushiStationMerge",
  name: "Sushi Station - Merge",
  run: async ({ token, game, args: [shouldCook] }) => {
    await activateSushiTab(game, log);

    log("ensuring tiers are visible");

    if (!(await ensureTiersVisible(game, log))) {
      return;
    }

    const regions = buildSushiRegions();

    log("calibrating available cells");

    const { availableCells, counts } = await calibrateAvailableCells(
      game,
      regions
    );

    const priorityCells = getPriorityCells(availableCells);

    log(
      `calibrated ${availableCells.size} available cells (normal ${counts.normal}, red ${counts.red}, yellow ${counts.yellow}, occupied ${counts.occupied})`
    );

    if (availableCells.size === 0) {
      log("no available cells, aborting");
      return;
    }

    logger.log("sushi-station-merge - starting continuous merge loop");

    while (true) {
      token.throwIfCancelled();

      const cells = await readSushiCells(game, regions);

      const grouped = new Map<string, number[]>();
      cells.forEach((result, cell) => {
        if (result.match === null) {
          return;
        }
        const indices = grouped.get(result.match);
        if (indices) {
          indices.push(cell);
        } else {
          grouped.set(result.match, [cell]);
        }
      });

      const hardCapTemplate = SUSHI_TEMPLATES.at(-1)!;

      let actedThisIteration = false;
      for (const [tier, indices] of grouped) {
        if (indices.length < 2) {
          continue;
        }
        if (tier === hardCapTemplate) {
          logger.log(
            `sushi-station-merge - skipping ${tier} hard cap (defensive)`
          );
          continue;
        }

        const from = cellToPoint(indices[0]!);
        const to = cellToPoint(indices[1]!);
        const fromCol = indices[0]! % SUSHI_GRID.COLUMNS;
        const fromRow = Math.floor(indices[0]! / SUSHI_GRID.COLUMNS);
        const toCol = indices[1]! % SUSHI_GRID.COLUMNS;
        const toRow = Math.floor(indices[1]! / SUSHI_GRID.COLUMNS);

        logger.log(
          `sushi-station-merge - merging ${tier} [${fromRow},${fromCol}] -> [${toRow},${toCol}]`
        );

        token.throwIfCancelled();
        await game.drag(from, to, SUSHI_DRAG_OPTIONS);
        actedThisIteration = true;
        break;
      }

      if (!actedThisIteration) {
        const board = buildBoardFromResults(cells);
        if (!isBoardSorted(board, priorityCells)) {
          const moves = planSortDrags(board, priorityCells);
          if (moves.length > 0) {
            logger.log(`sushi-station-merge - sorting ${moves.length} drags`);
            for (const move of moves) {
              logger.log(
                `sushi-station-merge - sort drag ${move.tier} [${move.fromRow},${move.fromCol}] -> [${move.toRow},${move.toCol}]`
              );
              token.throwIfCancelled();
              await game.drag(move.from, move.to, SUSHI_DRAG_OPTIONS);
            }
            actedThisIteration = true;
          }
        }
      }

      if (!actedThisIteration && shouldCook) {
        const emptyCount = countEmptyCells(cells, availableCells);
        if (emptyCount > 0) {
          logger.log(
            `sushi-station-merge - no pairs, cooking ${emptyCount} sushi`
          );
          const cookButton = await game.look({ image: SUSHI_COOK });
          if (cookButton.length > 0) {
            await game.click(cookButton[0]!.point, {
              ...SUSHI_CLICK_OPTIONS,
              times: emptyCount,
            });
          }
        }
      }
    }
  },
});
