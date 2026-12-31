// A sort's Moves and Swaps sent with no read between them, and one read of the
// whole Board after the last (#840, ADR 0124). What did not land is the
// caller's to repair.

import {
  type Board,
  type BoardDifference,
  boardDiff,
  slotName,
  type Sushi,
  sushiAt,
} from "@/shared/sushi/board";
import { plural } from "@/shared/sushi/words";
import type { Game } from "../../../game/game";
import {
  type BoardRead,
  type BoardReader,
  slotPositions,
} from "./board-reader";
import {
  type CarriedStep,
  type CarryOutcome,
  describeDiff,
  VERIFY_TIMEOUT_MS,
} from "./carry-out";
import { SUSHI_DRAG_OPTIONS } from "./sushi-station-constants";

/**
 * The wait after each release of a batch. Live on 2026-12-31, 240 Swaps each:
 * 31 ms lost 17.5 %, 60 ms 1.3 % at 0.128 s a Swap, 100 ms 0.8 % at 0.175 s,
 * 155 ms 5.8 % (unexplained). The neighbours of 60 (45, 75, 90) are not
 * measured: `general.debug.sushiSwapPace` takes them as `gaps`.
 */
export const SORT_GAP_MS = 60;
/** Reads of a batch's end at most, for a Board that never stops changing. */
const END_LOOKS_LIMIT = 50;
/** Differing Slots the log line names. */
const NAMED_SLOTS = 6;

export type Batch = {
  /** Drags sent; fewer than planned when a guard read showed a lost one. */
  readonly sent: number;
  readonly guardReads: number;
  /** The last drag never showed, so it and those before it may still land. */
  readonly mayStillLand: boolean;
};

/** What a Slot may hold: a Tier, nothing, or what no read can tell. */
type Content = Sushi | undefined;

/**
 * Sends the steps `SORT_GAP_MS` apart and compares one read with the last
 * Prediction.
 *
 * The Merge guard: for each Slot dragged since the last read, everything it
 * could hold whichever of those drags the game took (a drag gives both its
 * Slots the union). A drag that could find two equal Tiers, or no sushi to
 * pick up, is sent only after a read that shows the Board as predicted; any
 * other read ends the batch there.
 */
export const carryBatch = async (
  steps: readonly CarriedStep[],
  start: BoardRead,
  game: Game,
  reader: BoardReader,
  options: { readonly now?: () => number } = {}
): Promise<CarryOutcome & { batch: Batch }> => {
  const merge = steps.find((s) => s.kind === "merge");
  if (merge !== undefined) {
    throw new Error(
      `a batch takes only Moves and Swaps, not a Merge of ${slotName(merge.from)} onto ${slotName(merge.to)}`
    );
  }
  const points = slotPositions();
  const now = options.now ?? Date.now;
  /** The last read. */
  let base = start;
  /** What each Slot dragged since `base` could hold. */
  let could = new Map<number, ReadonlySet<Content>>();
  let sent = 0;
  let sentAt = 0;
  let guardReads = 0;

  const contentsOf = (at: number): ReadonlySet<Content> =>
    could.get(at) ?? new Set([sushiAt(base.board, at)]);
  const isRisky = ({ from, to }: CarriedStep): boolean => {
    const target = contentsOf(to);
    return (
      target.has("unreadable") ||
      target.has(undefined) ||
      [...contentsOf(from)].some((s) => typeof s !== "number" || target.has(s))
    );
  };

  /**
   * Reads until the Board is as predicted, or the last drag shows, or its time
   * is over. The game takes the drags in the order sent, so once the last one
   * shows, one that does not is lost.
   */
  const readBack = async (
    last: CarriedStep,
    /** An earlier drag since `base` changed the last one's target too. */
    isTargetShared: boolean
  ): Promise<{
    read: BoardRead;
    diff: BoardDifference[];
    mayStillLand: boolean;
  }> => {
    const isLastShown = (board: Board): boolean => {
      const [source, target] = [
        sushiAt(board, last.from),
        sushiAt(board, last.to),
      ];
      // While a sushi is held its Slot is empty and the target can already
      // read it: a Swap has landed only when both Slots hold one.
      return (
        !isTargetShared &&
        typeof target === "number" &&
        target !== sushiAt(base.board, last.to) &&
        (last.kind === "move" || typeof source === "number")
      );
    };
    const endsAt = sentAt + VERIFY_TIMEOUT_MS;
    let read = await reader.read({
      until: {
        previous: base.read,
        watch: [last.from, last.to],
        timeoutMs: VERIFY_TIMEOUT_MS,
      },
    });
    for (let look = 1; ; look++) {
      const diff = boardDiff(read.board, last.prediction);
      const isShown = isLastShown(read.board);
      const left = endsAt - now();
      if (
        diff.length === 0 ||
        (isShown && diff.every((d) => d.read !== "unreadable")) ||
        read.read.timedOut ||
        left <= 0 ||
        look >= END_LOOKS_LIMIT
      ) {
        return { read, diff, mayStillLand: diff.length > 0 && !isShown };
      }
      read = await reader.read({
        until: {
          previous: read.read,
          watch: diff.map((d) => d.position),
          timeoutMs: left,
          // Something did change: these are no Frozen Frames.
          mayRunOut: true,
        },
      });
    }
  };

  const ended = (
    read: BoardRead,
    diff: readonly BoardDifference[],
    mayStillLand: boolean
  ): CarryOutcome & { batch: Batch } => {
    const outcome = {
      read,
      merges: 0,
      moves: sent,
      done: steps.slice(0, sent),
      batch: { sent, guardReads, mayStillLand },
    };
    if (diff.length === 0) {
      return { kind: "done", ...outcome };
    }
    const dropped = boardDiff(read.board, base.board).length === 0;
    return {
      kind: "mismatch",
      ...outcome,
      ...(dropped ? { moves: 0, done: [], droppedDrags: 1 } : {}),
      dropped,
      line: `repair — batch of ${sent}: ${
        dropped
          ? "nothing on the Board changed, no drag was taken"
          : `${plural(diff.length, "Slot")} not as predicted, ${describeDiff(diff.slice(0, NAMED_SLOTS))}${diff.length > NAMED_SLOTS ? " and more" : ""}`
      }`,
    };
  };

  let isTargetShared = false;
  for (const [i, step] of steps.entries()) {
    if (isRisky(step) && could.size > 0) {
      guardReads++;
      const { read, diff, mayStillLand } = await readBack(
        steps[i - 1]!,
        isTargetShared
      );
      if (diff.length > 0) {
        return ended(read, diff, mayStillLand);
      }
      base = read;
      could = new Map();
    }
    if (isRisky(step)) {
      throw new Error(
        `refused: ${slotName(step.from)} onto ${slotName(step.to)} is no Move or Swap on the Board as read`
      );
    }
    isTargetShared = could.has(step.to);
    const both = new Set([...contentsOf(step.from), ...contentsOf(step.to)]);
    await game.drag(points[step.from]!, points[step.to]!, {
      ...SUSHI_DRAG_OPTIONS,
      interval: SORT_GAP_MS,
    });
    sent++;
    sentAt = now();
    reader.acted([step.from, step.to]);
    could.set(step.from, both);
    could.set(step.to, both);
  }
  const last = steps.at(-1);
  if (last === undefined) {
    return ended(start, [], false);
  }
  const { read, diff, mayStillLand } = await readBack(last, isTargetShared);
  return ended(read, diff, mayStillLand);
};
