import type { DragOptions, Game, Point } from "../../game/game";
import { type CancellationToken, delay } from "../../utils/cancellation-token";

/**
 * What a read says about a drag: it did what it was sent for, nothing changed
 * (the game lost it), or something else changed.
 */
export type DragOutcome = "landed" | "unchanged" | "other";

export type CheckedDrag<R> = {
  from: Point;
  to: Point;
  options?: DragOptions;
  /** Reads what the drag should change. It must look anew on each call. */
  read: () => Promise<R>;
  judge: (read: R) => DragOutcome;
  /** How long one drag gets to show, from when it was sent. */
  timeoutMs?: number;
  intervalMs?: number;
  /** The most times the drag is sent, the first one included. */
  maxSends?: number;
};

export type CheckedDragResult<R> = {
  outcome: DragOutcome;
  /** How often the drag was sent. */
  sends: number;
  /** The read the outcome was judged on. */
  read: R;
};

/** Longer than the longest stall measured, about 1 s (#292). */
const TIMEOUT_MS = 1500;
const INTERVAL_MS = 50;
const MAX_SENDS = 3;

/**
 * Sends one drag and reads until it landed or its time is over. Only a drag
 * that changed nothing is sent again, up to a limit; one that ended elsewhere
 * goes back to the caller, who has to plan again (docs/game-input.md).
 */
export const checkedDrag = async <R>(
  game: Game,
  token: CancellationToken,
  drag: CheckedDrag<R>
): Promise<CheckedDragResult<R>> => {
  const maxSends = drag.maxSends ?? MAX_SENDS;
  for (let sends = 1; ; sends++) {
    token.throwIfCancelled();
    await game.drag(drag.from, drag.to, drag.options);
    const deadline = Date.now() + (drag.timeoutMs ?? TIMEOUT_MS);
    for (;;) {
      // Asked before the read, so the last read is never an early one.
      const isLast = Date.now() >= deadline;
      const read = await drag.read();
      const outcome = drag.judge(read);
      if (outcome === "landed") {
        return { outcome, sends, read };
      }
      if (isLast) {
        if (outcome === "unchanged" && sends < maxSends) {
          break;
        }
        return { outcome, sends, read };
      }
      await delay(drag.intervalMs ?? INTERVAL_MS, token);
    }
  }
};
