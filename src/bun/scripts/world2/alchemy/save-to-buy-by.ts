// The Save a mode of the Alchemy Script may spend by: one from after the start
// of the app, or of the game when that was restarted.

import type { SaveSnapshot } from "../../../save/save-holder";
import type { AlchemyMemory } from "./memory";
import type { ModeDeps } from "./way-in";

/** Longer than the 5 minutes a Save may lag. */
const NEWER_SAVE_MS = 6 * 60_000;

/** A Save that may be bought by, waited for if need be. null, and said why,
 *  when none came. */
export const saveToBuyBy = async ({
  log,
  memory,
  now,
  save,
}: Pick<ModeDeps, "log" | "now" | "save"> & {
  memory: AlchemyMemory;
}): Promise<SaveSnapshot | null> => {
  if (save.latest() === null) {
    log("warn", "nothing done: no Save yet, sign in to sync one");
    return null;
  }
  let hasSaid = false;
  for (const end = now() + NEWER_SAVE_MS; ;) {
    const latest = save.latest();
    const tooOld =
      latest === null ? "app" : memory.tooOldFor(memory.builtAt(latest));
    if (latest !== null && tooOld === null) {
      return latest;
    }
    const start = `the ${tooOld} was started`;
    if (!hasSaid) {
      log("info", `wait for a Save from after ${start}`);
      hasSaid = true;
    }
    const left = end - now();
    if (
      left <= 0 ||
      (await save.waitForNewer(latest?.receivedAt ?? 0, {
        timeoutMs: left,
      })) === null
    ) {
      log("warn", `nothing done: no Save came from after ${start}`);
      return null;
    }
  }
};
