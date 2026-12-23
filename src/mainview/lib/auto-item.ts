// An Auto's Queue item and its settings (#241, ADR 0012): the settings are
// Run args, so a change on the page gives the item new args, and its next Run
// takes them.
import type { QueueItem, ScriptMap } from "@/types/scripts";

/** The Script's Auto items in the Queue whose settings differ from `settings`. */
export const autoItemsToUpdate = (
  scriptId: keyof ScriptMap,
  queue: readonly QueueItem[],
  settings: object
): string[] =>
  queue
    .filter(
      (i) =>
        i.scriptId === scriptId &&
        i.args[0] === "auto" &&
        JSON.stringify(i.args[1] ?? {}) !== JSON.stringify(settings)
    )
    .map((i) => i.itemId);
