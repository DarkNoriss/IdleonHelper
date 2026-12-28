// What the page offers while Auto is in the Queue: to stop it after the Cycle it
// plays now (#753, ADR 0111).
import type { QueueItem } from "@/types/scripts";
import { isAutoItem, isMode, SUSHI_SCRIPT_ID } from "./auto-item";

export type StopOffer = {
  itemId: string;
  /** Its last Run is asked for already. */
  isStopping: boolean;
};

export const stopOffer = (queue: readonly QueueItem[]): StopOffer | null => {
  const auto = queue.find(
    (i) => i.scriptId === SUSHI_SCRIPT_ID && isAutoItem(i.args)
  );
  return auto === undefined
    ? null
    : { itemId: auto.itemId, isStopping: isMode("last")(auto.args) };
};
