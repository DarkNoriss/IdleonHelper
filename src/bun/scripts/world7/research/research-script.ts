import { join } from "node:path";
import { errorMessage } from "../../../../shared/error-message";
import { ALL_JOBS } from "../../../../shared/research/due";
import type { ResearchArgs } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { setState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import { runContext } from "../../../utils/run-context";
import { defineScript, type NextRun } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { researchCycles } from "./app-cycles";
import { researchForecasts } from "./app-forecasts";
import { runResearchAuto } from "./auto";
import { createAutoMemory } from "./auto-memory";
import { runBuys } from "./buy";
import { createBuyMemory } from "./buy-memory";
import { createLensMemory } from "./lens-memory";
import { runLenses } from "./lenses";
import { createTripMemory } from "./memory";
import { pastCycles } from "./past-cycles";
import {
  createAutoPlanning,
  createResearchPlanning,
  createShapePlanning,
  PLANNING_WORKER_FILE,
} from "./planning-thread";
import type { Memories } from "./research-now";
import { firstForecastOf } from "./session-forecast";
import { createShapeMemory } from "./shape-memory";
import { runShapes } from "./shapes";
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
const memories: Memories = {
  trips: createTripMemory((state) => setState("researchTrip", state)),
  buys: createBuyMemory((hidden) => setState("researchHiddenPoints", hidden)),
  lenses: createLensMemory((rate) => setState("researchRate", rate)),
  shapes: createShapeMemory((additive) =>
    setState("researchAdditive", additive)
  ),
};

const auto = createAutoMemory(
  (state) => setState("researchAuto", state),
  () => {
    try {
      return pastCycles(researchCycles())[0]?.investment ?? null;
    } catch (error) {
      log(
        "warn",
        `the past Research Cycles do not read: ${errorMessage(error)}`
      );
      return null;
    }
  }
);

/** The one Research Script (#372); its mode is the first Run arg. `auto` plays
 *  what is due and returns when it looks again (ADR 0012); the other modes run
 *  once. */
export default defineScript<ResearchArgs, NextRun | undefined>({
  id: "world7.research.research",
  name: "Research",
  run: async ({ game, token, save, args }) => {
    const common = {
      game,
      save,
      memories,
      log,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      clearScreen: async () => {
        await closeLavaMessage(game, token, log);
        await closePanels(game, token, log);
      },
    };
    const thread = {
      workerPath: join(workersDir(), PLANNING_WORKER_FILE),
      log,
    };
    switch (args[0]) {
      case "auto": {
        // One Research session per Queue item.
        const sessionId = runContext.getStore()?.runId ?? "research";
        const planning = createAutoPlanning(thread, token);
        // A second worker, so that no plan waits for the 30 days.
        const forecasting = createAutoPlanning(thread, token);
        const first = firstForecastOf({
          sessionId,
          store: researchForecasts(),
          ask: forecasting.forecast,
          onKept: ({ rateBack, totalAhead }) =>
            auto.forecast(sessionId, { at: Date.now(), rateBack, totalAhead }),
          log,
        });
        try {
          const next = await runResearchAuto({
            ...common,
            auto,
            sessionId,
            switches: { ...ALL_JOBS, ...args[1] },
            plan: planning.plan,
            lensJob: planning.lensJob,
            shapeJob: planning.shapeJob,
            onPlan: first.onPlan,
            isLocked: () => game.sessionLocked(),
            keep: (summary) => {
              try {
                researchCycles().append(sessionId, summary);
              } catch (error) {
                log(
                  "warn",
                  `the Research Cycle was not kept: ${errorMessage(error)}`
                );
              }
            },
          });
          await first.settled();
          return next;
        } finally {
          planning.dispose();
          forecasting.dispose();
        }
      }
      case "observations":
        await runObservationTrip(common);
        return undefined;
      case "buy":
        await runBuys(common, args[1]);
        return undefined;
      case "lenses": {
        const planning = createResearchPlanning(thread);
        try {
          const isPlaced = await runLenses({
            ...common,
            plan: (request) => planning.answer(request, token),
          });
          if (isPlaced) {
            auto.endInvestment();
          }
        } finally {
          planning.dispose();
        }
        return undefined;
      }
      case "shapes": {
        const planning = createShapePlanning(thread);
        try {
          await runShapes({
            ...common,
            plan: (request) => planning.answer(request, token),
            given: args[1],
          });
        } finally {
          planning.dispose();
        }
        return undefined;
      }
      default:
        log("error", `unknown mode ${String(args[0])}`);
        return undefined;
    }
  },
});
