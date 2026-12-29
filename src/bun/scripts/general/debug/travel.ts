// The travel helper by hand (ADR 0118): asks it one thing in the game and
// logs the answer. `goTo` spends a teleport when the character is elsewhere.

import { parseWhereabouts } from "../../../../parsers/whereabouts";
import { mapName } from "../../../../shared/world-map/maps";
import { reachableMaps } from "../../../../shared/world-map/reach";
import type { TravelDebugMode } from "../../../../types/scripts";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { createTravel } from "../../game-nav/travel";
import { closePanels } from "../../game-nav/world-map";

const log = (level: "info" | "warn", msg: string): void =>
  logger[level === "warn" ? "warn" : "log"](`travel: ${msg}`);

export default defineScript<[TravelDebugMode, number?]>({
  id: "general.debug.travel",
  name: "Debug: Travel",
  run: async ({ game, token, save, args: [mode, map] }) => {
    const latest = save.latest();
    const whereabouts = latest === null ? null : parseWhereabouts(latest.save);
    if (whereabouts === null) {
      throw new Error(
        "no Save that names the active character and its kills left"
      );
    }
    const travel = createTravel(
      {
        game,
        log,
        wait: (ms) => delay(ms, token),
        now: Date.now,
        clearScreen: async () => {
          await closeLavaMessage(game, token, log);
          return closePanels(game, token, log);
        },
      },
      whereabouts
    );
    const saved = whereabouts.currentMap;
    log(
      "info",
      `by the Save: on ${saved === null ? "no map it names" : `${mapName(saved)} (${saved})`}, ${reachableMaps(whereabouts).length} maps open`
    );
    if (mode === "where") {
      const at = await travel.whereAmI();
      log(
        "info",
        `whereAmI: ${typeof at === "number" ? `${mapName(at)} (${at})` : at}`
      );
      return;
    }
    if (map === undefined) {
      throw new Error(`${mode} needs a map number`);
    }
    const named = `${mapName(map)} (${map})`;
    if (mode === "isOn") {
      log("info", `isOn ${named}: ${await travel.isOn(map)}`);
      return;
    }
    log(
      "info",
      `the Save has ${named} ${travel.shouldReach(map) ? "open" : "closed"}`
    );
    log("info", `goTo ${named}: ${await travel.goTo(map)}`);
  },
});
