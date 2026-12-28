import { join } from "node:path";
import { errorMessage } from "../../../../shared/error-message";
import type { ResearchCycleSummary } from "../../../../shared/research/cycle-summary";
import { ALL_JOBS } from "../../../../shared/research/due";
import type { ResearchArgs } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { setState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { runContext } from "../../../utils/run-context";
import { keptFrameDirFor } from "../../../utils/transcript-sink";
import { frameKeeper } from "../../_shared/frame-keeper";
import {
  always,
  type AutoResult,
  defineScript,
  isAutoMode,
} from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { noGameStands } from "../minehead/app-memory";
import { researchCycles } from "./app-cycles";
import { researchForecasts } from "./app-forecasts";
import { log, memories, researchAfterRestart } from "./app-memory";
import { beforeAuto, runResearchAuto } from "./auto";
import { createAutoMemory } from "./auto-memory";
import { runBuys } from "./buy";
import { runLenses } from "./lenses";
import { pastInvestments } from "./past-cycles";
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
      return pastInvestments(researchCycles());
    } catch (error) {
      log(
        "warn",
        `the past Research Cycles do not read: ${errorMessage(error)}`
      );
      return new Map();
    }
  }
);

/** One for each check of a Lens job in which every drop is lost twice. */
const MOST_FRAMES = 20;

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
  onCutOff: ([mode]) => {
    if (mode === "auto") {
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
  run: async ({ game, token, save, args }) => {
    const itemId = runContext.getStore()?.runId ?? "";
    const run = {
      game,
      save,
      memories,
      log,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      keepFrame: frameKeeper(
        game,
        () => (itemId === "" ? null : keptFrameDirFor(itemId)),
        log,
        "research",
        MOST_FRAMES
      ),
      clearScreen: async () => {
        await noGameStands(game, token);
        await closeLavaMessage(game, token, log);
        return closePanels(game, token, log);
      },
    };
    const hasNewSave = () => researchAfterRestart.hasNewSave(run);
    const thread = {
      workerPath: join(workersDir(), PLANNING_WORKER_FILE),
      log,
    };
    if (args[0] === "auto") {
      // One Research session per Queue item.
      const sessionId = itemId === "" ? "research" : itemId;
      const ended = await beforeAuto({ ...run, auto, sessionId }, hasNewSave);
      if (ended !== null) {
        return ended;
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
          auto,
          sessionId,
          switches: { ...ALL_JOBS, ...args[1] },
          plan: planning.plan,
          lensJob: planning.lensJob,
          shapeJob: planning.shapeJob,
          onPlan: first.onPlan,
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
    if (!(await hasNewSave())) {
      return undefined;
    }
    switch (args[0]) {
      case "observations":
        await runObservationTrip(run);
        return undefined;
      case "buy":
        await runBuys(run, args[1]);
        return undefined;
      case "lenses": {
        const planning = createResearchPlanning(thread);
        try {
          const placedFor = await runLenses({
            ...run,
            plan: (request) => planning.answer(request, token),
          });
          if (placedFor !== null) {
            auto.endInvestment(placedFor);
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
            ...run,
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
