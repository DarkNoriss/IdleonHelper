import { queueEngine } from "../queue/index";
import { logger } from "../utils/index";
import type { ScriptDescriptor } from "./define-script";

/** Hands every script to the queue engine. The view drives the queue over RPC. */
export const registerAllScripts = (scripts: ScriptDescriptor[]): void => {
  queueEngine.registerScripts(scripts);
  logger.log(`Registered ${scripts.length} scripts`);
};
