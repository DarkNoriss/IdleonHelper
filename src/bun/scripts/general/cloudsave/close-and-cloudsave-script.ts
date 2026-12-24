import { logger } from "../../../utils/index";
import { always, defineScript } from "../../define-script";
import { closeMenu } from "../../keys";
import { cloudsave } from "./cloudsave";

export default defineScript({
  id: "general.closeAndCloudsave",
  name: "Close & Cloudsave",
  startsOver: always,
  run: async ({ token, game }) => {
    logger.log(
      "close-and-cloudsave - pressing ESCAPE to close any open sub-screen"
    );
    await closeMenu(game, token);
    const ok = await cloudsave(token, game);
    if (!ok) {
      throw new Error("cloudsave flow failed");
    }
    logger.log("close-and-cloudsave - completed successfully");
  },
});
