import { liveGameControl } from "../backend/backend-client";
import { lookInPlay } from "../freeze/in-play";
import { createQueueBlock } from "../freeze/queue-block";
import { createGameRun, createProbeRun } from "../game/index";
import { setState } from "../state-hub";
import { beginRun, endRun } from "../utils/index";
import { createQueueEngine } from "./engine";
import { createFreezeBoard } from "./freeze-board";

export type { AdhocRunInfo, QueueEngine } from "./engine";

/** What the app tells the player about a frozen game. */
export const freezeBoard = createFreezeBoard((state) =>
  setState("freeze", state)
);

/** Blocks the app's Queue while the game is frozen, or may be. */
export const queueBlock = createQueueBlock({
  look: () =>
    lookInPlay({ game: createGameRun().game, control: liveGameControl }),
  publish: freezeBoard.setActivity,
  goOn: () => queueEngine.goOn(),
});

/** The app's one Queue, on the live Game. */
export const queueEngine = createQueueEngine({
  openRun: createGameRun,
  openProbeRun: createProbeRun,
  emit: (snapshot) => setState("queue", snapshot),
  addNotice: freezeBoard.addNotice,
  isBlocked: queueBlock.isBlocked,
  transcript: { begin: beginRun, end: endRun },
});
