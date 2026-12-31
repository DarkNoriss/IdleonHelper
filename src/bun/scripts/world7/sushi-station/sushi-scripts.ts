import { existsSync } from "node:fs";
import { join } from "node:path";
import { SHAKER_KINDS, type ShakerKind } from "@/shared/sushi/shakers";
import type { SushiSettings } from "@/types/scripts";
import { resolveImagePath } from "../../../game/image-path";
import { assetsDir, workersDir } from "../../../paths";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import { runContext } from "../../../utils/run-context";
import { keptFrameDirFor } from "../../../utils/transcript-sink";
import { always, defineScript, type ScriptContext } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { noGameStands } from "../minehead/app-memory";
import { savedOf } from "../minehead/minehead-account";
import { log as awayLog, sushiAfterRestart, sushiSentAt } from "./app-memory";
import { type AtStationDeps, atStation } from "./at-station";
import { forgetGame } from "./cook";
import { runCook } from "./cook-loop";
import { runOrganize } from "./organize";
import { createSushiPlanning, PLANNING_WORKER_FILE } from "./planning-thread";
import { DOUBLER_MODE_ON } from "./shop";
import { runSpice } from "./spice";
import { closeStation, type StationLog } from "./station";
import { runUpgrade } from "./upgrade";

/** Doubler mode is checked once its template exists (none captured yet, #239). */
const doublerTarget = () =>
  existsSync(resolveImagePath(DOUBLER_MODE_ON.image, assetsDir()))
    ? DOUBLER_MODE_ON
    : null;

/** Kept Frames go beside the Run's transcript, in a folder named by its id. */
const frameDirOfRun = (): string | undefined => {
  const runId = runContext.getStore()?.runId;
  return runId === undefined ? undefined : keptFrameDirFor(runId);
};

const log: StationLog = (level, msg) =>
  level === "error"
    ? logger.error(msg)
    : level === "warn"
      ? logger.warn(msg)
      : logger.log(msg);

type SushiContext = ScriptContext<
  [SushiSettings?] | [ShakerKind, SushiSettings?]
>;

/** The way to the town, with what a Run is bound to. */
export const tripOf = ({
  game,
  save,
  token,
  onExit,
}: Omit<SushiContext, "args">): AtStationDeps => {
  const deps = {
    game,
    save,
    onExit,
    log: awayLog,
    wait: (ms: number) => delay(ms, token),
    now: Date.now,
    noGameStands: () => noGameStands(game, token),
    clearScreen: async () => {
      await noGameStands(game, token);
      await closeLavaMessage(game, token, awayLog);
      return closeStation(game, token, awayLog);
    },
    savedOf,
  };
  return { ...deps, hasNewSave: () => sushiAfterRestart.hasNewSave(deps) };
};

/** A planning worker of the Run (#258, ADR 0014), started at once so the first
 *  plan does not wait for it. */
const planningWorker = (name: string) =>
  createSushiPlanning({
    workerPath: join(workersDir(), PLANNING_WORKER_FILE),
    log: (level, msg) => log(level, `${name} ${msg}`),
  });

/** None is an Auto: each is started by hand (ADR 0119). */
const atRestart = {
  onGameRestarted: () => {
    sushiAfterRestart.gameRestarted();
    forgetGame();
  },
} as const;

/** These start over after a freeze: each sees what is left to do. */
const common = { ...atRestart, startsOver: always } as const;

/** Cooks, sorts and Merges until nothing is left to do or it is stopped, then
 *  organizes the Board. */
export const sushiCook = defineScript<[SushiSettings?], void>({
  ...common,
  id: "world7.sushiStation.cook",
  name: "Sushi Cook",
  run: async (context) => {
    const { game, save, token } = context;
    const [settings] = context.args;
    const frameDir = frameDirOfRun();
    const planning = planningWorker("sushi-cook:");
    // A second worker for a held Burst's stop (ADR 0048): its seconds of
    // forecasts run while the Burst's own re-plans go to `planning`.
    const forecasting = planningWorker("sushi-cook: forecasting");
    try {
      await atStation(tripOf(context), async (onExit) => {
        await runCook({
          game,
          save,
          token,
          onExit,
          log,
          planning,
          forecasting,
          ...(settings === undefined ? {} : { settings }),
          ...(frameDir === undefined ? {} : { frameDir }),
        });
      });
    } finally {
      planning.dispose();
      forecasting.dispose();
    }
  },
});

/** Puts the highest Tiers on the best Plates. */
export const sushiOrganize = defineScript<[SushiSettings?], void>({
  ...common,
  id: "world7.sushiStation.organize",
  name: "Sushi Organize",
  run: async (context) => {
    const { game, save, token } = context;
    const [settings] = context.args;
    const frameDir = frameDirOfRun();
    await atStation(tripOf(context), async (onExit) => {
      await runOrganize({
        game,
        save,
        token,
        onExit,
        log,
        ...(settings === undefined ? {} : { settings }),
        ...(frameDir === undefined ? {} : { frameDir }),
      });
    });
  },
});

/** Buys the best upgrades. */
export const sushiUpgrade = defineScript<[SushiSettings?], void>({
  ...common,
  id: "world7.sushiStation.upgrade",
  name: "Sushi Upgrade",
  run: async (context) => {
    const { game, save, token } = context;
    const [settings] = context.args;
    await atStation(tripOf(context), async () => {
      await runUpgrade({
        game,
        save,
        token,
        log,
        doubler: doublerTarget(),
        onSend: (at) => {
          sushiSentAt.upgrade = at;
        },
        ...(settings === undefined ? {} : { settings }),
      });
    });
  },
});

/** Uses the Shaker it is given once, if that gains something now (ADR 0120); for
 *  Salt and Pepper it Cooks the Board full first. It
 *  does not start over after a freeze: nobody knows whether the use was spent. */
export const sushiSpice = defineScript<[ShakerKind, SushiSettings?], void>({
  ...atRestart,
  id: "world7.sushiStation.spice",
  name: "Sushi Spice",
  run: async (context) => {
    const { game, save, token } = context;
    const [kind, settings] = context.args;
    // The dev command server can start it with anything.
    if (!SHAKER_KINDS.includes(kind)) {
      throw new Error(`Spice needs one of ${SHAKER_KINDS.join(", ")}`);
    }
    const frameDir = frameDirOfRun();
    // Its fill and sort are Cook's, planned off the thread; Saffron has none.
    const planning =
      kind === "saffron" ? undefined : planningWorker("sushi-spice:");
    try {
      await atStation(tripOf(context), async (onExit) => {
        await runSpice(
          {
            game,
            save,
            token,
            log,
            onExit,
            onSend: (at) => {
              sushiSentAt[kind] = at;
            },
            ...(planning === undefined ? {} : { planning }),
            ...(settings === undefined ? {} : { settings }),
            ...(frameDir === undefined ? {} : { frameDir }),
          },
          kind
        );
      });
    } finally {
      planning?.dispose();
    }
  },
});
