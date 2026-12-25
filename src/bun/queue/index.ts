import { join } from "node:path";
import { Utils } from "electrobun/bun";
import {
  getConnectionStatus,
  liveGameControl,
} from "../backend/backend-client";
import type { AutoFacts } from "../due-list/entry";
import { createAppDueList } from "../due-list/index";
import { DUE_TABLE } from "../due-list/table";
import { createQueueFreeze } from "../freeze/queue-freeze";
import { createGameRun, createProbeRun } from "../game/index";
import { localSaveDir } from "../local-save/local-save";
import {
  createLocalSaveThread,
  LOCAL_SAVE_WORKER_FILE,
} from "../local-save/local-save-thread";
import { workersDir } from "../paths";
import { saveHolder } from "../save/save-holder";
import { isAutoMode } from "../scripts/define-script";
import { mineheadKeepsWayHome } from "../scripts/world7/minehead/app-memory";
import { researchKeepsWayHome } from "../scripts/world7/research/app-memory";
import { setState } from "../state-hub";
import { beginRun, endRun, keptFrameDirFor, logger } from "../utils/index";
import { createQueueEngine } from "./engine";
import { createFreezeBoard } from "./freeze-board";
import { createKeptAutos, KEPT_AUTOS_FILE } from "./kept-autos";
import { onNewGameClock } from "./new-game-clock";
import { takeOwnerMark } from "./owner-mark";

export type { AdhocRunInfo, QueueEngine } from "./engine";

/** What the app tells the player about a frozen game. */
export const freezeBoard = createFreezeBoard((state) =>
  setState("freeze", state)
);

const queueFreeze = createQueueFreeze({
  control: liveGameControl,
  game: () => createGameRun().game,
  openLocalSave: () =>
    createLocalSaveThread({
      workerPath: join(workersDir(), LOCAL_SAVE_WORKER_FILE),
      dir: localSaveDir(),
      log: (level, message) => logger[level](message),
    }),
  publish: freezeBoard.setActivity,
  publishSwitch: freezeBoard.setRestartOn,
  addNotice: freezeBoard.addNotice,
  leavesAuto: () => researchKeepsWayHome() || mineheadKeepsWayHome(),
  keptFrameDir: keptFrameDirFor,
  engine: () => queueEngine,
  onBack: (back) => queueEngine.gameIsBack(back),
});

/** Blocks the app's Queue while the game is frozen, or may be. */
export const queueBlock = queueFreeze.block;

/** Restarts a Frozen game while the player has that turned on. */
export const gameRestart = queueFreeze.restart;

/** Null until `bringBackAutos`: nothing is kept before that. */
let keptAutos: ReturnType<typeof createKeptAutos> | null = null;

/** What the player set for each Auto, as the view last said it. */
const autoSettings = new Map<string, Record<string, unknown>>();

/** Each Auto with its args: those it runs with, or would be started with. */
const autosNow = (): Record<string, AutoFacts> => {
  const { queue } = queueEngine.get();
  const offArgs = (scriptId: string): readonly unknown[] | null => {
    const settings = autoSettings.get(scriptId);
    return settings === undefined
      ? (keptAutos?.argsOf(scriptId) ?? null)
      : ["auto", settings];
  };
  return Object.fromEntries(
    AUTO_SCRIPTS.map((scriptId) => {
      const items = queue.filter((item) => item.scriptId === scriptId);
      const on = items.find(queueEngine.isAuto);
      return [
        scriptId,
        {
          isOn: on !== undefined,
          args: on?.args ?? offArgs(scriptId),
          otherModes: items.flatMap(({ args: [mode] }) =>
            typeof mode === "string" && !isAutoMode([mode]) ? [mode] : []
          ),
        },
      ];
    })
  );
};

/** The Scripts of the Due list. */
const AUTO_SCRIPTS = [...new Set(DUE_TABLE.map(({ script }) => script.id))];

const dueList = createAppDueList(autosNow);

/** The app's one Queue, on the live Game. */
export const queueEngine = createQueueEngine({
  openRun: createGameRun,
  openProbeRun: createProbeRun,
  emit: (snapshot) => {
    keptAutos?.keep(snapshot);
    setState("queue", snapshot);
    dueList.queueChanged();
  },
  addNotice: freezeBoard.addNotice,
  isBlocked: queueBlock.isBlocked,
  onResume: queueFreeze.onResume,
  onPause: queueFreeze.onPause,
  onEmptied: () => {
    keptAutos?.forgetLost();
    queueFreeze.onEmptied();
  },
  onCleared: () => keptAutos?.forgetLost(),
  // Without its backend the app plays nothing until it is started again, so
  // what fails then was not turned off. A PC that shuts down can end the
  // backend first.
  onFailedOut: (itemId) => {
    if (getConnectionStatus() === "error") {
      keptAutos?.lose(itemId);
    }
  },
  onRunEnded: (run) => dueList.runEnded(run),
  watchRun: queueFreeze.watchRun,
  transcript: { begin: beginRun, end: endRun },
});

/** At the app start, once the Scripts are registered: the Autos that were on
 *  come back, if no other app that runs owns the data folder (ADR 0091). */
export const bringBackAutos = (): void => {
  const { userData } = Utils.paths;
  keptAutos = createKeptAutos({
    file: join(userData, KEPT_AUTOS_FILE),
    mark: takeOwnerMark(userData),
    publishNote: (note) => setState("queueNote", note),
    log: (level, message) => logger[level](`queue: ${message}`),
  });
  keptAutos.bringBack(queueEngine);
  onNewGameClock(saveHolder, queueEngine.releaseReturned);
};

export const autoSettingsCame = (
  scriptId: string,
  settings: Record<string, unknown>
): void => {
  autoSettings.set(scriptId, settings);
  dueList.queueChanged();
};

/** Once the Autos are back: from now on the Due list follows the Save. */
export const startDueList = dueList.start;

/** The app quits: what its end does to the Queue turns no Auto off. */
export const stopKeepingAutos = (): void => keptAutos?.stop();
