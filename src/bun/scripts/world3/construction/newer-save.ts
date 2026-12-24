import type { CogMemory, KnownCogs } from "./cog-memory";
import { type ModeDeps, savedConstruction } from "./way-in";

/** Longer than the 5 minutes a Save may lag. */
const NEWER_SAVE_MS = 5 * 60_000;

/** The Cogs in a Save written after the last change in the game (ADR 0065),
 *  waiting for one if need be; null when none came. */
export const newerSave = async (
  deps: ModeDeps & { memory: CogMemory }
): Promise<KnownCogs | null> => {
  const { memory, now, save } = deps;
  for (const end = now() + NEWER_SAVE_MS; ;) {
    const latest = save.latest();
    if (latest !== null && memory.builtAt(latest) > memory.shownFrom()) {
      const newer = savedConstruction(deps);
      return newer === null ? null : memory.now(newer, memory.builtAt(latest));
    }
    const left = end - now();
    if (
      left <= 0 ||
      (await save.waitForNewer(latest?.receivedAt ?? 0, {
        timeoutMs: left,
      })) === null
    ) {
      return null;
    }
  }
};
