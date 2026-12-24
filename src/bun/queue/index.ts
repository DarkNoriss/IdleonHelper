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
import { setState } from "../state-hub";
import { beginRun, endRun, logger } from "../utils/index";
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
  engine: () => queueEngine,
  onBack: (back) => queueEngine.gameIsBack(back),
});

/** Blocks the app's Queue while the game is frozen, or may be. */
export const queueBlock = queueFreeze.block;

/** The app's one Queue, on the live Game. */
export const queueEngine = createQueueEngine({
  openRun: createGameRun,
  openProbeRun: createProbeRun,
  emit: (snapshot) => {
    setState("queue", snapshot);
    queueFreeze.queueChanged(snapshot);
  },
  addNotice: freezeBoard.addNotice,
  isBlocked: queueBlock.isBlocked,
  onResume: queueBlock.goOnWithAnyone,
  watchRun: queueFreeze.watchRun,
  transcript: { begin: beginRun, end: endRun },
});
