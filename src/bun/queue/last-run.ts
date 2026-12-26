import type { QueueEngine } from "./engine";

/**
 * Ends an Auto without cutting its Run off (#753, ADR 0117): the item gets the
 * args of its last Run, which is no Auto's and so does not come back. It comes
 * right after the Run in progress, or at once when none is. False when the item
 * is not in the Queue.
 */
export const endWithLastRun = (
  engine: Pick<QueueEngine, "updateArgs" | "runNext">,
  itemId: string,
  args: unknown[]
): boolean => engine.updateArgs(itemId, args) && engine.runNext(itemId);
