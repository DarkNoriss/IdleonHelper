// The Sushi Script's Queue items: its id, and which mode an item runs.
import type { SushiMode } from "@/types/scripts";

export const SUSHI_SCRIPT_ID = "world7.sushiStation.sushi";

/** Whether a Sushi Script item's args run `mode`. */
export const isMode =
  (mode: SushiMode) =>
  (args: readonly unknown[]): boolean =>
    args[0] === mode;

/** Whether an item is Auto's; also when it was asked to stop after its Cycle,
 *  which can still be playing. */
export const isAutoItem = (args: readonly unknown[]): boolean =>
  isMode("auto")(args) || isMode("last")(args);
