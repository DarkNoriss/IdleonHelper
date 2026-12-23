// The Sushi Script's Queue items: its id, and which mode an item runs.
import type { SushiMode } from "@/types/scripts";

export const SUSHI_SCRIPT_ID = "world7.sushiStation.sushi";

/** Whether a Sushi Script item's args run `mode`. */
export const isMode =
  (mode: SushiMode) =>
  (args: readonly unknown[]): boolean =>
    args[0] === mode;
