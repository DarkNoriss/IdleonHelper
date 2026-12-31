// The Moves and Swaps of a sort, for Cook, Spice's fill and Organize (ADR
// 0124): the first plan goes as one batch, and what that did not bring into
// place is repaired with a read after each drag, a lost one sent again before
// the next (ADR 0123). And what it all took, in the log.

import { slotName } from "@/shared/sushi/board";
import { plural } from "@/shared/sushi/words";
import type { Game } from "../../../game/game";
import type { BoardRead, BoardReader } from "./board-reader";
import { type Batch, carryBatch, SORT_GAP_MS } from "./carry-batch";
import {
  type CarriedStep,
  type CarryOutcome,
  carryOut,
  type Resend,
  SORT_SENDS_LIMIT,
  SWAPPED_BACK_PLANS_LIMIT,
} from "./carry-out";
import type { StationLog } from "./station";
import { StationStop } from "./station-stop";

const dragText = ({ from, to }: Pick<Resend, "from" | "to">): string =>
  `${slotName(from)} onto ${slotName(to)}`;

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
  /** The last resend of each drag that needed one, over all the plans. */
  const resends: Resend[] = [];

  /** With a read after each drag. */
  const carryEach = async (
    steps: readonly CarriedStep[],
    read: BoardRead,
    mayStillLand: boolean
  ): Promise<CarryOutcome> => {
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
        onResend: (resend) => {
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
    return outcome;
  };

  /** Whether the next plan is the first one after the batch. */
  let isAfterBatch = false;
  return {
    /** Carries one plan out from the Board as read: the first as a batch, the
     *  later ones as its repair. Stops the Run when
     *  `SWAPPED_BACK_PLANS_LIMIT` in a row end on a Swap swapped back. */
    carry: async (
      steps: readonly CarriedStep[],
      read: BoardRead
    ): Promise<CarryOutcome> => {
      startedAt ??= now();
      areSwaps &&= steps.every((s) => s.kind === "swap");
      if (batch === null && sort.readsEach !== true) {
        planned = steps.length;
        const outcome = await carryBatch(steps, read, sort.game, sort.reader, {
          now,
        });
        ({ batch } = outcome);
        isAfterBatch = true;
        return outcome;
      }
      const mayStillLand = isAfterBatch && batch?.mayStillLand === true;
      isAfterBatch = false;
      return carryEach(steps, read, mayStillLand);
    },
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
