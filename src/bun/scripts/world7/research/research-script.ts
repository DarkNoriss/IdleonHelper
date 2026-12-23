import type { ResearchMode } from "../../../../types/scripts";
import { setState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { createTripMemory } from "./memory";
import { runObservationTrip } from "./trip";

const log = (level: "info" | "warn" | "error", msg: string): void => {
  const line = `research: ${msg}`;
  if (level === "error") {
    logger.error(line);
  } else if (level === "warn") {
    logger.warn(line);
  } else {
    logger.log(line);
  }
};

/** Kept while the app runs, and shown on the Research page. */
const memory = createTripMemory((state) => setState("researchTrip", state));

/** The one Research Script (#372); its mode is the first Run arg. */
export default defineScript<[ResearchMode]>({
  id: "world7.research.research",
  name: "Research",
  run: async ({ game, token, save, args: [mode] }) => {
    if (mode !== "observations") {
      log("error", `unknown mode ${String(mode)}`);
      return;
    }
    await runObservationTrip({
      game,
      save,
      memory,
      log,
      wait: (ms) => delay(ms, token),
      now: Date.now,
      clearScreen: async () => {
        await closeLavaMessage(game, token, log);
        await closePanels(game, token, log);
      },
    });
  },
});
