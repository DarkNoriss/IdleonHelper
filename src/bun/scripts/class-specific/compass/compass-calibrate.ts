import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import {
  calibrateCompassCenter,
  openCompass,
  scrollInAtCenter,
} from "./compass-utils";

export default defineScript({
  id: "classSpecific.compass.calibrate",
  name: "Compass Calibrate Center",
  run: async ({ game }) => {
    await openCompass(game);
    const center = await calibrateCompassCenter(game);
    await scrollInAtCenter(game, center);
    logger.log("Calibrate: done -> copy the logged center into COMPASS_CENTER");
  },
});
