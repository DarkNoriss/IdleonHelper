// Auto's Queue item and its settings (#241, ADR 0012): the settings are
// Run args read each Cycle, so a change on the Advisor gives the item new
// args, and its next Cycle takes them.
import type { QueueItem, SushiMode, SushiSettings } from "@/types/scripts";

export const SUSHI_SCRIPT_ID = "world7.sushiStation.sushi";

/** Whether a Sushi Script item's args run `mode`. */
export const isMode =
  (mode: SushiMode) =>
  (args: readonly unknown[]): boolean =>
    args[0] === mode;

/** Auto's items in the Queue whose settings differ from `settings`. */
export const autoItemsToUpdate = (
  queue: readonly QueueItem[],
  settings: SushiSettings
): string[] =>
  queue
    .filter(
      (i) =>
        i.scriptId === SUSHI_SCRIPT_ID &&
        isMode("auto")(i.args) &&
        JSON.stringify(i.args[1] ?? {}) !== JSON.stringify(settings)
    )
    .map((i) => i.itemId);
