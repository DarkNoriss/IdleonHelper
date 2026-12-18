import { GlobalShortcut } from "electrobun/bun";
import { queueEngine } from "../queue/index";
import { logger } from "../utils/index";

const HOTKEY = "Control+Shift+Q";

export type PanicResult = {
  cancelledItemIds: string[];
};

export const panicExit = (): PanicResult => {
  const snapshot = queueEngine.get();
  const cancelledItemIds = [
    ...(snapshot.runningItem ? [snapshot.runningItem.itemId] : []),
    ...snapshot.queue.filter((i) => i.status === "queued").map((i) => i.itemId),
    ...queueEngine.cancelAdhoc(),
  ];
  queueEngine.pause();
  queueEngine.clear();
  queueEngine.resume();
  logger.log(
    `dev: panic triggered - cancelled ${cancelledItemIds.length} item(s)`
  );
  return { cancelledItemIds };
};

export const registerPanicHotkey = (): void => {
  const ok = GlobalShortcut.register(HOTKEY, () => {
    panicExit();
  });
  if (ok) {
    logger.log(`dev: ${HOTKEY} panic hotkey armed`);
  } else {
    logger.warn(`dev: failed to register ${HOTKEY} panic hotkey`);
  }
};

export const unregisterPanicHotkey = (): void => {
  GlobalShortcut.unregister(HOTKEY);
};
