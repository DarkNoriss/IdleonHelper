import { GlobalShortcut } from "electrobun/bun";
import { queueEngine } from "../queue/index";
import { logger } from "../utils/index";

const HOTKEY = "Control+Shift+Q";

export type PanicResult = {
  cancelledItemIds: string[];
};

export const panicExit = (): PanicResult => {
  // Stops the running Run and every ad-hoc Run and empties the Queue, so no
  // Queue item comes back afterwards (ADR 0012).
  const cancelledItemIds = queueEngine.stopAll();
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
