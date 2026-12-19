import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import { buildSushiRegions, getPriorityCells } from "./sushi-station-constants";
import {
  calibrateAvailableCells,
  ensureTiersVisible,
} from "./sushi-station-game";
import { runPlannedSort } from "./sushi-station-sort-runner";

const log = (msg: string): void => logger.log(`sushi-station-sort - ${msg}`);

export default defineScript({
  id: "world7.sushiStation.sushiStationSort",
  name: "Sushi Station - Sort",
  run: async ({ token, game }) => {
    log("ensuring tiers are visible");

    if (!(await ensureTiersVisible(game, log))) {
      return;
    }

    const regions = buildSushiRegions();

    log("calibrating available cells");

    const { availableCells } = await calibrateAvailableCells(game, regions);

    const priorityCells = getPriorityCells(availableCells);

    log(`calibrated ${availableCells.size} available cells`);

    if (availableCells.size === 0) {
      log("no available cells, aborting");
      return;
    }

    const result = await runPlannedSort(
      regions,
      availableCells,
      priorityCells,
      game,
      token
    );

    log(`sort complete (${result.drags} drags)`);
  },
});
