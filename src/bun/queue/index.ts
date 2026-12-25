import { join } from "node:path";
import { liveGameControl } from "../backend/backend-client";
import { createQueueFreeze } from "../freeze/queue-freeze";
import { createGameRun, createProbeRun } from "../game/index";
import { localSaveDir } from "../local-save/local-save";
import {
  createLocalSaveThread,
  LOCAL_SAVE_WORKER_FILE,
} from "../local-save/local-save-thread";
import { workersDir } from "../paths";
import { mineheadKeepsWayHome } from "../scripts/world7/minehead/app-memory";
import { researchKeepsWayHome } from "../scripts/world7/research/app-memory";
import { setState } from "../state-hub";
import { beginRun, endRun, keptFrameDirFor, logger } from "../utils/index";
import { createQueueEngine } from "./engine";
import { createFreezeBoard } from "./freeze-board";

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

/** The app's one Queue, on the live Game. */
export const queueEngine = createQueueEngine({
  openRun: createGameRun,
  openProbeRun: createProbeRun,
  emit: (snapshot) => setState("queue", snapshot),
  addNotice: freezeBoard.addNotice,
  isBlocked: queueBlock.isBlocked,
  onResume: queueFreeze.onResume,
  onPause: queueFreeze.onPause,
  onEmptied: queueFreeze.onEmptied,
  watchRun: queueFreeze.watchRun,
  transcript: { begin: beginRun, end: endRun },
});
