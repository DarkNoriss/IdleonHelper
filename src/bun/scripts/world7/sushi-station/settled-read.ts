// A read of a Board that has stopped changing (#840, ADR 0124). What is planned
// from a Board that drags are still on their way to meets another one.

import { type Board, boardDiff } from "@/shared/sushi/board";
import type { BoardRead, BoardReader } from "./board-reader";

/**
 * How long after it was sent a drag may still land. `guess`: the slowest first
 * change measured is 0.55 s (#337), and nothing measured says that none is
 * later than this. A drag later still is not covered (ADR 0124).
 */
export const LATE_DRAG_MS = 2600;
/** The same for the rest of a sort in which a drag landed later than that.
 *  `guess`: twice it. */
export const SEEN_LATE_DRAG_MS = 2 * LATE_DRAG_MS;
/** How long the Board must stay as it is once two reads differed. `guess`, from
 *  the 150 to 300 ms a dropped sushi's label takes to read again (#259). */
export const QUIET_MS = 300;
/** Past the time it must wait, how long a Board may go on changing before the
 *  last read is taken all the same. `guess`. */
export const SETTLE_LIMIT_MS = 2000;
/** The reads of one wait at most; a guard for a clock that stands still. */
const LOOKS_LIMIT = 200;

/**
 * Reads the whole Board, at least once more, until two reads in a row agree:
 * the last `lateUntil` or later, unless the Board shows that every drag sent
 * was taken or lost (`isAllIn`), and `QUIET_MS` after a change.
 */
export const readSettled = async (
  reader: BoardReader,
  first: BoardRead,
  options: {
    readonly now: () => number;
    /** Until when a drag sent before may still land. */
    readonly lateUntil?: number;
    readonly isAllIn?: (board: Board) => boolean;
  }
): Promise<{ read: BoardRead; isSettled: boolean }> => {
  const { now, lateUntil = 0 } = options;
  const watch = first.read.slots.map((_, at) => at);
  const endsAt = Math.max(lateUntil, now()) + SETTLE_LIMIT_MS;
  let read = first;
  let quietUntil = 0;
  for (let look = 1; ; look++) {
    const until = options.isAllIn?.(read.board)
      ? quietUntil
      : Math.max(lateUntil, quietUntil);
    const left = until - now();
    const next = await reader.read(
      left <= 0
        ? {}
        : {
            until: {
              previous: read.read,
              watch,
              timeoutMs: left,
              // That nothing changes is what it hopes for: no Frozen Frames.
              mayRunOut: true,
            },
          }
    );
    const isSame = boardDiff(next.board, read.board).length === 0;
    read = next;
    if (isSame && (left <= 0 || next.read.timedOut || now() >= until)) {
      return { read, isSettled: true };
    }
    if (!isSame) {
      quietUntil = now() + QUIET_MS;
    }
    if (now() >= endsAt || look >= LOOKS_LIMIT) {
      return { read, isSettled: false };
    }
  }
};
