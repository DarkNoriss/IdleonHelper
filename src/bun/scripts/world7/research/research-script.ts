import { join } from "node:path";
import { errorMessage } from "../../../../shared/error-message";
import type { ResearchCycleSummary } from "../../../../shared/research/cycle-summary";
import { ALL_JOBS } from "../../../../shared/research/due";
import type { ResearchArgs } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { setState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { runContext } from "../../../utils/run-context";
import {
  always,
  type AutoResult,
  defineScript,
  isAutoMode,
} from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { noGameStands } from "../minehead/app-memory";
import { awayForResearch } from "../who-has-character";
import { researchCycles } from "./app-cycles";
import { researchForecasts } from "./app-forecasts";
import {
  log,
  memories,
  researchAfterRestart,
  researchLeft,
} from "./app-memory";
import { beforeAuto, runResearchAuto } from "./auto";
import { createAutoMemory } from "./auto-memory";
import { runBuys } from "./buy";
import { runLenses } from "./lenses";
import { pastCycles } from "./past-cycles";
import {
  createAutoPlanning,
  createResearchPlanning,
  createShapePlanning,
  PLANNING_WORKER_FILE,
} from "./planning-thread";
import { firstForecastOf } from "./session-forecast";
import { runShapes } from "./shapes";
import { runObservationTrip } from "./trip";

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
  },
  researchLeft
);

const keepCycle = (sessionId: string, summary: ResearchCycleSummary): void => {
  try {
    researchCycles().append(sessionId, summary);
  } catch (error) {
    log("warn", `the Research Cycle was not kept: ${errorMessage(error)}`);
  }
};

/** What Auto returns: when it looks again, how its work ended, and its Research
 *  Cycle, if any. */
type AutoRun = AutoResult & { summary?: ResearchCycleSummary };

/** The one Research Script (#372); its mode is the first Run arg. `auto` plays
 *  what is due and returns when it looks again (ADR 0012); the other modes run
 *  once. */
export default defineScript<ResearchArgs, AutoRun | undefined>({
  id: "world7.research.research",
  name: "Research",
  isAuto: isAutoMode,
  startsOver: always,
  onCutOff: ([mode], { itemId, startsOver }) => {
    researchAfterRestart.cutOff(itemId, startsOver);
    if (mode === "auto") {
      auto.cutOff(startsOver);
      auto.ends(null, null);
    }
  },
  // Not at the end of the Run, which may have been cut off all the same.
  onCompleted: (result, { itemId }) => {
    if (result?.summary !== undefined) {
      keepCycle(itemId, result.summary);
    }
  },
  onGameRestarted: () => {
    researchAfterRestart.gameRestarted();
    auto.forgetGame();
  },
  onCharacterBack: researchAfterRestart.characterBack,
  run: async ({ game, token, save, args }) => {
    const run = {
      game,
      save,
      memories,
      log,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      clearScreen: async () => {
        await noGameStands(game, token);
        await closeLavaMessage(game, token, log);
        return closePanels(game, token, log);
      },
    };
    const itemId = runContext.getStore()?.runId ?? "";
    const beforeMode = () => researchAfterRestart.beforeMode(itemId, run);
    const thread = {
      workerPath: join(workersDir(), PLANNING_WORKER_FILE),
      log,
    };
    if (args[0] === "auto") {
      // One Research session per Queue item.
      const sessionId = itemId === "" ? "research" : itemId;
      const start = await beforeAuto(
        {
          ...run,
          auto,
          sessionId,
          keepWayHome: () => researchAfterRestart.cutOff(itemId, true),
        },
        beforeMode
      );
      if (!("before" in start)) {
        return start;
      }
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
      let summary: ResearchCycleSummary | undefined;
      try {
        const next = await runResearchAuto({
          ...run,
          ...start.before,
          auto,
          sessionId,
          switches: { ...ALL_JOBS, ...args[1] },
          plan: planning.plan,
          lensJob: planning.lensJob,
          shapeJob: planning.shapeJob,
          onPlan: first.onPlan,
          awayFor: awayForResearch,
          isLocked: () => game.sessionLocked(),
          keep: (made) => {
            summary = made;
          },
        });
        await first.settled();
        return { ...next, summary };
      } catch (error) {
        // A stop: no result says what the Research Cycle did.
        if (summary !== undefined) {
          keepCycle(sessionId, summary);
        }
        throw error;
      } finally {
        planning.dispose();
        forecasting.dispose();
      }
    }
    const before = await beforeMode();
    if (before === null) {
      return undefined;
    }
    const common = { ...run, ...before };
    switch (args[0]) {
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
