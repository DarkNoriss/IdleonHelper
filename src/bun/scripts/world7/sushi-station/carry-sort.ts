// The Moves and Swaps of a sort, for Cook, Spice's fill and Organize (ADR
// 0124): the first plan goes as one batch, and what that did not bring into
// place is repaired with a read after each drag, a lost one sent again before
// the next (ADR 0123). And what it all took, in the log.

import {
  type Board,
  boardDiff,
  slotName,
  sushiAt,
  withSushi,
} from "@/shared/sushi/board";
import { plural } from "@/shared/sushi/words";
import type { Game } from "../../../game/game";
import type { BoardRead, BoardReader } from "./board-reader";
import { type Batch, carryBatch, SORT_GAP_MS } from "./carry-batch";
import {
  type CarriedStep,
  type CarryOutcome,
  carryOut,
  describeDiff,
  noneTakenText,
  type Resend,
  SORT_SENDS_LIMIT,
  SWAPPED_BACK_PLANS_LIMIT,
} from "./carry-out";
import { LATE_DRAG_MS, readSettled, SEEN_LATE_DRAG_MS } from "./settled-read";
import type { StationLog } from "./station";
import { StationStop } from "./station-stop";

const dragText = ({ from, to }: Pick<Resend, "from" | "to">): string =>
  `${slotName(from)} onto ${slotName(to)}`;

/**
 * A batch's last drag as a step of its own on this Board. Once it shows, all of
 * the batch was taken or lost, as the game takes the drags in the order sent.
 * And it can meet no equal Tier, whichever of them land before it: the batch
 * checked that of both its Slots. A drag of a new plan could.
 */
const sentAgain = (
  { kind, from, to }: CarriedStep,
  board: Board
): CarriedStep => ({
  kind,
  from,
  to,
  prediction: withSushi(
    board,
    new Map([
      [from, sushiAt(board, to) ?? null],
      [to, sushiAt(board, from) ?? null],
    ])
  ),
});

export const createSortCarrier = (sort: {
  game: Game;
  reader: BoardReader;
  log: StationLog;
  now: () => number;
  /** What the log lines start with. */
  name: "sort" | "organize";
  /** No batch: a read after each drag of the first plan too. For the Swap pace
   *  test, which measures it and repairs with it. */
  readsEach?: boolean;
  onResend?: (resend: Resend) => void;
}) => {
  const { log, now, name } = sort;
  let batch: Batch | null = null;
  /** The drags of the batch's plan, sent or not. */
  let planned = 0;
  /** The drags taken with a read after each. */
  const single: CarriedStep[] = [];
  let replans = 0;
  /** Plans that ended on a Swap swapped back, since a drag last stayed. */
  let swappedBack = 0;
  let areSwaps = true;
  let startedAt: number | null = null;
  /** Two reads of the Board in a row, which agreed. */
  let agreed: BoardRead | null = null;
  /** The batch's drags when none was taken, until one of a repair is. */
  let batchNotTaken = 0;
  /** How long a drag of the repair may still land after it was sent. */
  let lateMs = LATE_DRAG_MS;
  /** When the last drag of the repair was sent. */
  const drags: { lastAt: number | null } = { lastAt: null };
  /** The last resend of each drag that needed one, over all the plans. */
  const resends: Resend[] = [];

  /** With a read after each drag. */
  const carryEach = async (
    steps: readonly CarriedStep[],
    read: BoardRead,
    mayStillLand: boolean
  ): Promise<CarryOutcome> => {
    let isResent = false;
    const outcome = await carryOut(
      steps,
      read,
      sort.game,
      sort.reader,
      () => {},
      {
        now,
        sends: SORT_SENDS_LIMIT,
        mayStillLand,
        drags,
        onResend: (resend) => {
          isResent = true;
          if (resend.send > 2) {
            resends.pop();
          }
          resends.push(resend);
          sort.onResend?.(resend);
          log(
            "info",
            `${name} — ${dragText(resend)}: ${resend.why === "lost" ? "not taken" : "showed late and was swapped back"}, send ${resend.send} of ${resend.of}`
          );
        },
      }
    );
    single.push(...outcome.done);
    if (outcome.kind === "mismatch") {
      replans++;
    }
    if (outcome.moves > 0) {
      swappedBack = 0;
    }
    if (outcome.kind === "mismatch" && outcome.droppedDrags === 0) {
      swappedBack++;
      if (swappedBack >= SWAPPED_BACK_PLANS_LIMIT) {
        log("info", outcome.line);
        log(
          "error",
          `stop — ${swappedBack} plans in a row ended on a Swap that showed late and was swapped back`
        );
        throw new StationStop("swapped back");
      }
    }
    if (batch === null) {
      return outcome;
    }
    // The next plan, or that none is left, is told from this read. A drag that
    // was sent once and showed is the last there was; any other may have one
    // more on its way.
    const isInDoubt = mayStillLand || isResent;
    const mayLand = isInDoubt || outcome.kind === "mismatch";
    if (isInDoubt && outcome.kind === "mismatch" && !outcome.dropped) {
      // What showed was a drag from before: this game is later than thought.
      lateMs = SEEN_LATE_DRAG_MS;
    }
    const { read: settled } = await readSettled(sort.reader, outcome.read, {
      now,
      lateUntil: mayLand ? (drags.lastAt ?? 0) + lateMs : 0,
    });
    const diff = boardDiff(settled.board, outcome.read.board);
    if (diff.length === 0) {
      return { ...outcome, read: settled };
    }
    if (outcome.kind === "done") {
      replans++;
    }
    const { merges, moves, done } = outcome;
    return {
      kind: "mismatch",
      read: settled,
      merges,
      moves,
      done,
      dropped: false,
      line: `re-plan — the Board changed after the repair: ${describeDiff(diff)}`,
    };
  };

  /**
   * The Board read again until two reads agree, before a batch is sent on it:
   * one wrong label would spread through the whole batch. Null when the plan
   * holds on that read; else the outcome that has it planned again.
   */
  const misreadStart = async (
    read: BoardRead
  ): Promise<{ replan: CarryOutcome | null; isSettled: boolean }> => {
    const { read: again, isSettled } = await readSettled(sort.reader, read, {
      now,
    });
    const diff = boardDiff(again.board, read.board);
    if (isSettled) {
      agreed = again;
    }
    return {
      isSettled,
      replan:
        diff.length === 0
          ? null
          : {
              kind: "mismatch",
              read: again,
              merges: 0,
              moves: 0,
              done: [],
              dropped: false,
              line: `re-plan — the next reads of the Board differ from the one the ${name} was planned on: ${describeDiff(diff)}; nothing was sent`,
            },
    };
  };

  /** The batch's last drag, while no read has shown it. */
  let unseen: CarriedStep | null = null;
  /** No batch: no two reads agreed. */
  let isUnsteady = false;
  return {
    /** Carries one plan out from the Board as read: the first as a batch, the
     *  later ones as its repair. When the batch's last drag never showed, that
     *  one alone is sent again in place of the plan (`sentAgain`). Stops the Run when
     *  `SWAPPED_BACK_PLANS_LIMIT` in a row end on a Swap swapped back. */
    carry: async (
      steps: readonly CarriedStep[],
      read: BoardRead
    ): Promise<CarryOutcome> => {
      startedAt ??= now();
      areSwaps &&= steps.every((s) => s.kind === "swap");
      if (batch === null && sort.readsEach !== true && !isUnsteady) {
        if (read !== agreed) {
          const { replan, isSettled } = await misreadStart(read);
          if (!isSettled) {
            isUnsteady = true;
            log(
              "info",
              `${name} — the reads of the Board do not agree, so no batch: a read after each drag`
            );
          }
          if (replan !== null) {
            return replan;
          }
          if (isUnsteady) {
            return carryEach(steps, read, false);
          }
        }
        planned = steps.length;
        const outcome = await carryBatch(steps, read, sort.game, sort.reader, {
          now,
        });
        ({ batch } = outcome);
        unseen = batch.mayStillLand ? steps[batch.sent - 1]! : null;
        batchNotTaken =
          outcome.kind === "mismatch" && outcome.dropped ? batch.sent : 0;
        return outcome;
      }
      const outcome =
        unseen === null
          ? await carryEach(steps, read, false)
          : await carryEach([sentAgain(unseen, read.board)], read, true);
      if (outcome.kind === "done" || !outcome.dropped) {
        batchNotTaken = 0;
        unseen = null;
      }
      return outcome;
    },
    /** What the stop at `DROPPED_DRAGS_LIMIT` says: the drags really sent, where
     *  `droppedInARow` counts a batch as one. */
    noneTaken: (dropped: number): string =>
      batchNotTaken === 0
        ? noneTakenText(dropped)
        : `${noneTakenText(dropped - 1 + batchNotTaken)} (${batchNotTaken} in the batch, ${dropped - 1} in the repair)`,
    /** Logs what the whole sort took; nothing when it sent no drag. */
    end: (): void => {
      if (startedAt === null) {
        return;
      }
      const count = batch === null ? single.length : planned;
      const how =
        batch === null
          ? "a read after each"
          : `batch of ${batch.sent} at ${SORT_GAP_MS} ms, ${
              single.length === 0
                ? "none repaired"
                : `${single.length} repaired (${single.map(dragText).join(", ")})`
            }, ${plural(batch.guardReads, "guard read")}`;
      const again =
        resends.length === 0
          ? ""
          : `; ${resends.length} sent again: ${resends.map((r) => `${dragText(r)} (${r.send} sends)`).join(", ")}`;
      log(
        "info",
        `${name} — ${plural(count, areSwaps ? "Swap" : "Move/Swap")} in ${((now() - startedAt) / 1000).toFixed(1)} s: ${how}${again}${replans === 0 ? "" : `; ${plural(replans, "re-plan")}`}`
      );
    },
  };
};
