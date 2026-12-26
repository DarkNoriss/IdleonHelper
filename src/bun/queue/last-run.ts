import type { QueueItem } from "../../types/scripts";
import type { QueueEngine } from "./engine";

/** Its args start with this mode once an Auto has only its last Run to come. */
const LAST_MODE = "last";

/** Whether an item has only its last Run to come, or is in it. While it runs,
 *  the Run in progress can still be one of the Auto that it was. */
export const isOnLastRun = ({ args }: Pick<QueueItem, "args">): boolean =>
  args[0] === LAST_MODE;

const hasLastRun = (
  engine: Pick<QueueEngine, "get">,
  itemId: string
): boolean =>
  engine
    .get()
    .queue.some((item) => item.itemId === itemId && isOnLastRun(item));

/**
 * Ends an Auto without cutting its Run off (#753, ADR 0117): the item gets the
 * args of its last Run, which is no Auto's and so does not come back. It comes
 * right after the Run in progress, or at once when none is. For all others the
 * player took the Auto out: the Daily Auto does not put it back. False when the
 * item is no Auto, or not in the Queue.
 */
export const endWithLastRun = (
  engine: Pick<QueueEngine, "endAuto" | "runNext">,
  itemId: string,
  args: unknown[]
): boolean => engine.endAuto(itemId, args) && engine.runNext(itemId);

/** New args by the page. An item that has only its last Run to come keeps its
 *  own: a page that did not hear of it yet would make it an Auto again. */
export const updateItemArgs = (
  engine: Pick<QueueEngine, "get" | "updateArgs">,
  itemId: string,
  args: unknown[]
): boolean => !hasLastRun(engine, itemId) && engine.updateArgs(itemId, args);

/** "clear all": it leaves the Run in progress, and drops what was asked for
 *  after it. A last Run is asked for again, or its item would wait for the time
 *  its Auto was due. */
export const clearQueue = (
  engine: Pick<QueueEngine, "clear" | "get" | "runNext">
): void => {
  engine.clear();
  for (const { itemId } of engine.get().queue) {
    if (hasLastRun(engine, itemId)) {
      engine.runNext(itemId);
    }
  }
};
