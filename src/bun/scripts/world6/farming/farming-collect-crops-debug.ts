import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import {
  buildOvergrowthRegions,
  FARMING_GRID,
  OVERGROWTH_MATCHER,
  OVERGROWTH_TEMPLATES,
} from "./farming-constants";

export default defineScript({
  id: "world6.farming.farmingCollectCropsDebug",
  name: "Farming - Collect Crops Debug",
  run: async ({ token, game }) => {
    token.throwIfCancelled();

    const regions = buildOvergrowthRegions();

    logger.log(
      `farming-collect-crops-debug - scanning ${regions.length} crop positions`
    );

    const results = await game.classify(
      {
        regions,
        templates: OVERGROWTH_TEMPLATES,
        matcher: OVERGROWTH_MATCHER,
      },
      { debug: true }
    );

    logger.log("farming-collect-crops-debug - scan results");

    let matchCount = 0;
    for (const [regionIndex, result] of results.entries()) {
      const col = regionIndex % FARMING_GRID.COLUMNS;
      const row = Math.floor(regionIndex / FARMING_GRID.COLUMNS);
      const pixels = `pixels=${result.nonZeroPixels}`;
      const match = result.match
        ? `MATCH: ${result.match} (${(result.score * 100).toFixed(1)}%)`
        : `no match (similarity: ${(result.score * 100).toFixed(1)}%)`;
      const debug = result.debugPath ? ` saved: ${result.debugPath}` : "";
      logger.log(
        `plot [${row},${col}] (index ${regionIndex}): ${pixels}, ${match}${debug}`
      );
      if (result.match) {
        matchCount++;
      }
    }

    logger.log(
      `farming-collect-crops-debug - ${matchCount} of ${regions.length} plots have overgrowth`
    );
  },
});
