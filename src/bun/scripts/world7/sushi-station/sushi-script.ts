import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { resolveImagePath } from "../../../game/image-path";
import { assetsDir, workersDir } from "../../../paths";
import { setState } from "../../../state-hub";
import { logger } from "../../../utils/index";
import { runContext } from "../../../utils/run-context";
import { transcriptPathFor } from "../../../utils/transcript-sink";
import { defineScript, type NextRun } from "../../define-script";
import { sushiSessions } from "./app-sessions";
import { runAutoCycle } from "./auto";
import type { LiveSink } from "./live-cycle";
import { createSushiPlanning, PLANNING_WORKER_FILE } from "./planning-thread";
import { DOUBLER_MODE_ON } from "./shop";
import {
  runSushiMode,
  SUSHI_MODES,
  type SushiMode,
  type SushiSettings,
  type SushiUpgradeBuy,
} from "./sushi-modes";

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
  if (runId === undefined) {
    return undefined;
  }
  const dir = join(dirname(transcriptPathFor(runId)), `${runId}-frames`);
  mkdirSync(dir, { recursive: true });
  return dir;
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

/**
 * The one Sushi Station Script; its mode is the first Run arg, the settings
 * the second, the `upgrade` mode's buy list the third. `auto` plays one
 * Cycle and returns when the next is due (ADR 0012); the other modes run once.
 */
export default defineScript<
  [SushiMode, SushiSettings?, SushiUpgradeBuy[]?],
  NextRun | undefined
>({
  id: "world7.sushiStation.sushi",
  name: "Sushi Station",
  // The `upgrade` list says "one more level", not which: it would buy again.
  startsOver: ([mode]) => SUSHI_MODES.includes(mode) && mode !== "upgrade",
  // A Cycle that was cut off never ends: the page goes back to the plan.
  onCutOff: ([mode]) => {
    if (mode === "auto") {
      setState("sushiAuto", null);
    }
  },
  run: async ({ token, game, save, onExit, args: [mode, settings, buys] }) => {
    if (!SUSHI_MODES.includes(mode)) {
      logger.error(`sushi: unknown mode ${String(mode)}`);
      return undefined;
    }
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
      ...(settings === undefined ? {} : { settings }),
      ...(frameDir === undefined ? {} : { frameDir }),
    };
    try {
      if (mode === "auto") {
        // One Auto session per Auto Queue item (#250).
        const itemId = runContext.getStore()?.runId;
        // A second worker for a held Burst's stop (ADR 0048): its seconds of
        // forecasts run while the Burst's own re-plans go to `planning`.
        const forecasting = createSushiPlanning({
          workerPath: join(workersDir(), PLANNING_WORKER_FILE),
          log: (level, msg) => log(level, `sushi: forecasting ${msg}`),
        });
        let cycle: Awaited<ReturnType<typeof runAutoCycle>>;
        try {
          cycle = await runAutoCycle({
            ...common,
            forecasting,
            recentCycles: (since) => sushiSessions().recent(since),
            ...(itemId === undefined ? {} : { live: liveSink(itemId) }),
          });
        } finally {
          forecasting.dispose();
        }
        if (itemId !== undefined) {
          try {
            sushiSessions().append(itemId, cycle.summary);
          } catch (error) {
            logger.warn(
              `sushi: the Cycle summary was not kept - ${error instanceof Error ? error.message : String(error)}`
            );
          }
        }
        return cycle;
      }
      await runSushiMode({
        ...common,
        mode,
        ...(buys === undefined ? {} : { buys }),
      });
      return undefined;
    } finally {
      planning.dispose();
    }
  },
});
