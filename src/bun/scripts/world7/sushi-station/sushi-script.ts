import { existsSync } from "node:fs";
import { join } from "node:path";
import { resolveImagePath } from "../../../game/image-path";
import { assetsDir, workersDir } from "../../../paths";
import { getState, setState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import { runContext } from "../../../utils/run-context";
import { keptFrameDirFor } from "../../../utils/transcript-sink";
import { defineScript, isAutoMode, type WorkEnd } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { noGameStands } from "../minehead/app-memory";
import { savedOf } from "../minehead/minehead-account";
import { log as awayLog, sushiAfterRestart } from "./app-memory";
import { sushiSessions } from "./app-sessions";
import { type AutoCycle, forgetGame, runAutoCycle } from "./auto";
import type { LiveSink } from "./live-cycle";
import { createSushiPlanning, PLANNING_WORKER_FILE } from "./planning-thread";
import { DOUBLER_MODE_ON } from "./shop";
import { closeStation } from "./station";
import {
  runSushiMode,
  SUSHI_MODES,
  type SushiMode,
  type SushiSettings,
  type SushiUpgradeBuy,
} from "./sushi-modes";
import { createCycleTrip } from "./trip";

/** Doubler mode is checked once its template exists (none captured yet, #239). */
const doublerTarget = () =>
  existsSync(resolveImagePath(DOUBLER_MODE_ON.image, assetsDir()))
    ? DOUBLER_MODE_ON
    : null;

/**
 * Kept Frames go beside the Run's transcript, in a folder named by the
 * Queue item: the engine's `runId` is the item's id, so every Cycle of an
 * Auto session shares it.
 */
const frameDirOfRun = (): string | undefined => {
  const runId = runContext.getStore()?.runId;
  return runId === undefined ? undefined : keptFrameDirFor(runId);
};

const log = (level: "info" | "warn" | "error", msg: string): void =>
  level === "error"
    ? logger.error(msg)
    : level === "warn"
      ? logger.warn(msg)
      : logger.log(msg);

/** The Live Cycle of the session's next Cycle goes to the app's state (#278). */
const liveSink = (sessionId: string): LiveSink => {
  let kept = 0;
  try {
    kept = sushiSessions().read(sessionId).length;
  } catch {
    // The number only labels the panel: the Cycle plays on.
  }
  return {
    sessionId,
    cycle: kept + 1,
    publish: (state) => setState("sushiAuto", state),
  };
};

/** What the last Run of an Auto says of its work. A Cycle that the Daily Auto
 *  asked for can be cut off by a freeze or stopped by a pause: this Run then
 *  comes in its place, with that ask. The step can be asked for again (#753). */
type NoCycle = { work: WorkEnd };
const STOPPED_AFTER_CYCLE: NoCycle = {
  work: {
    kind: "failed",
    why: "its Auto was stopped after this Cycle, and the Cycle did not end",
    mayTryAgain: true,
  },
};

/**
 * The one Sushi Station Script; its mode is the first Run arg, the settings
 * the second, the `upgrade` mode's buy list the third. `auto` plays one
 * Cycle and returns when the next is due (ADR 0012); the other modes run once.
 * `last` ends an Auto after its Cycle and sends nothing (ADR 0111).
 */
export default defineScript<
  [SushiMode, SushiSettings?, SushiUpgradeBuy[]?],
  AutoCycle | NoCycle | undefined
>({
  id: "world7.sushiStation.sushi",
  name: "Sushi Station",
  isAuto: isAutoMode,
  // The `upgrade` list says "one more level", not which: it would buy again.
  startsOver: ([mode]) => SUSHI_MODES.includes(mode) && mode !== "upgrade",
  // A Cycle that was cut off never ends: the page goes back to the plan.
  onCutOff: ([mode], { itemId }) => {
    // The last Run of an Auto has its args while its Cycle still plays (#753).
    if (
      mode === "auto" ||
      (mode === "last" && getState("sushiAuto")?.sessionId === itemId)
    ) {
      setState("sushiAuto", null);
    }
  },
  // Not at the end of the Run: a Cycle that was cut off leaves no summary.
  onCompleted: (cycle, { itemId }) => {
    if (cycle !== undefined && "summary" in cycle) {
      sushiSessions().append(itemId, cycle.summary);
    }
  },
  onGameRestarted: () => {
    sushiAfterRestart.gameRestarted();
    forgetGame();
  },
  run: async ({ token, game, save, onExit, args: [mode, settings, buys] }) => {
    if (!SUSHI_MODES.includes(mode)) {
      logger.error(`sushi: unknown mode ${String(mode)}`);
      return undefined;
    }
    if (mode === "last") {
      return STOPPED_AFTER_CYCLE;
    }
    const itemId = runContext.getStore()?.runId;
    const away = {
      game,
      save,
      log: awayLog,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      clearScreen: async () => {
        await noGameStands(game, token);
        await closeLavaMessage(game, token, awayLog);
        return closeStation(game, token, awayLog);
      },
    };
    const trip = createCycleTrip({
      ...away,
      savedOf,
      hasNewSave: () => sushiAfterRestart.hasNewSave(away),
    });
    const frameDir = frameDirOfRun();
    // One planning worker for the Run (#258, ADR 0014), started now so the
    // first plan does not wait for it.
    const planning = createSushiPlanning({
      workerPath: join(workersDir(), PLANNING_WORKER_FILE),
      log: (level, msg) => log(level, `sushi: ${msg}`),
    });
    const common = {
      game,
      save,
      token,
      onExit,
      log,
      planning,
      doubler: doublerTarget(),
      noGameStands: () => noGameStands(game, token),
      ...(settings === undefined ? {} : { settings }),
      ...(frameDir === undefined ? {} : { frameDir }),
    };
    try {
      if (mode === "auto") {
        // A second worker for a held Burst's stop (ADR 0048): its seconds of
        // forecasts run while the Burst's own re-plans go to `planning`.
        const forecasting = createSushiPlanning({
          workerPath: join(workersDir(), PLANNING_WORKER_FILE),
          log: (level, msg) => log(level, `sushi: forecasting ${msg}`),
        });
        try {
          return await runAutoCycle({
            ...common,
            forecasting,
            trip,
            recentCycles: (since) => sushiSessions().recent(since),
            // One Auto session per Auto Queue item (#250).
            ...(itemId === undefined ? {} : { live: liveSink(itemId) }),
          });
        } finally {
          forecasting.dispose();
        }
      }
      await runSushiMode({
        ...common,
        mode,
        trip,
        ...(buys === undefined ? {} : { buys }),
      });
      return undefined;
    } finally {
      planning.dispose();
    }
  },
});
