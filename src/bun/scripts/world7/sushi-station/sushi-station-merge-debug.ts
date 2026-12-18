import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import {
  buildBoardFromResults,
  formatCell,
  getHighestTier,
  logBoardGrid,
} from "./sushi-station-board";
import {
  buildSushiRegions,
  SUSHI_GRID,
  SUSHI_TIERS_OFF,
  SUSHI_TIERS_ON,
} from "./sushi-station-constants";
import { calibrateAvailableCells, readSushiCells } from "./sushi-station-game";
import { planNextMerge } from "./sushi-station-planner";

const log = (msg: string): void => logger.log(`sushi-station-debug - ${msg}`);

export default defineScript({
  id: "world7.sushiStation.sushiStationMergeDebug",
  name: "Sushi Station - Debug",
  run: async ({ game }) => {
    // 1. Check tiers visibility and enable if off
    logger.log("sushi-station-debug - checking tiers visibility");

    const visibility = await game.look({
      tiersOn: { image: SUSHI_TIERS_ON },
      tiersOff: { image: SUSHI_TIERS_OFF },
    });

    const tiersOn = visibility.tiersOn;
    const tiersOff = visibility.tiersOff;

    logger.log(
      `sushi-station-debug - tiers on: ${tiersOn.length} matches, tiers off: ${tiersOff.length} matches`
    );

    if (tiersOff.length > 0) {
      logger.log("sushi-station-debug - tiers off, clicking to enable");
      await game.click(tiersOff[0]!.point);
      const confirm = await game.look({ image: SUSHI_TIERS_ON });
      if (confirm.length === 0) {
        logger.log("sushi-station-debug - failed to enable tiers");
        return;
      }
      logger.log("sushi-station-debug - tiers enabled");
    } else {
      logger.log("sushi-station-debug - tiers already on");
    }

    // 2. Scan grid with debug to save filtered images
    const regions = buildSushiRegions();

    logger.log(
      `sushi-station-debug - step 1: scanning ${regions.length} regions, debug=true`
    );

    const scan = await readSushiCells(game, regions, [], { debug: true });

    // Collect non-empty filtered images as templates
    const templates: string[] = [];
    scan.forEach((result, cell) => {
      if (result.nonZeroPixels >= 10 && result.debugPath) {
        templates.push(result.debugPath);
        const col = cell % SUSHI_GRID.COLUMNS;
        const row = Math.floor(cell / SUSHI_GRID.COLUMNS);
        logger.log(
          `sushi-station-debug - [${row},${col}] pixels=${result.nonZeroPixels} -> template`
        );
      }
    });

    logger.log(
      `sushi-station-debug - found ${templates.length} non-empty cells`
    );

    if (templates.length === 0) {
      logger.log("sushi-station-debug - no sushi found, done");
      return;
    }

    // 3. Re-scan using filtered images as templates to verify uniqueness
    logger.log(
      `sushi-station-debug - step 2: verifying with ${templates.length} templates`
    );

    const verify = await readSushiCells(game, regions, templates);

    // Count how many cells matched each template
    const matchCounts = new Map<string, number>();
    for (const result of verify) {
      if (result.image === null) {
        continue;
      }
      matchCounts.set(result.image, (matchCounts.get(result.image) ?? 0) + 1);
    }

    for (const [template, count] of matchCounts) {
      logger.log(
        `sushi-station-debug - ${template}: ${count} match${count > 1 ? "es" : ""}`
      );
    }

    // 4. Board + planner debug: scan with real templates, log grid, plan a merge
    log("step 3: board + planner debug");

    const { availableCells, cells: boardScan } = await calibrateAvailableCells(
      game,
      regions
    );

    const board = buildBoardFromResults(boardScan);
    logBoardGrid(log, "board:", board, availableCells);

    const highest = getHighestTier(board);
    if (highest === null) {
      log("board empty, no plan");
      return;
    }
    const buffCap = highest - 6;
    log(
      `highest T${highest}, buff cap T${buffCap}${buffCap < 1 ? " (buff inactive)" : ""}`
    );

    const plan = planNextMerge(board, buffCap, true);
    if (!plan) {
      log("no eligible 3+ merge in HOTEW range");
      return;
    }

    const sourceLabel = plan.cascadeFired ? "buff-firing" : "no buff";
    log(
      `chosen merge (${sourceLabel}): T${plan.mergeTier} ${formatCell(plan.fromCell)} -> ${formatCell(plan.toCell)} (result T${plan.resultTier})`
    );
    const triggerWord = plan.cascade.length === 1 ? "trigger" : "triggers";
    log(`predicted cascade: ${plan.cascade.length} ${triggerWord}`);
    for (const step of plan.cascade) {
      log(
        `  ${formatCell(step.cell)} T${step.tierBefore} -> T${step.tierAfter}`
      );
    }
  },
});
