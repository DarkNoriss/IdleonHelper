// The Moves and Swaps of a sort, for Cook, Spice's fill and Organize: one read
// after each, a lost one sent again before the next (#836, ADR 0123), and what
// that took in the log.

import { slotName } from "@/shared/sushi/board";
import { plural } from "@/shared/sushi/words";
import type { Game } from "../../../game/game";
import type { BoardRead, BoardReader } from "./board-reader";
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

const dragText = (r: Resend): string =>
  `${slotName(r.from)} onto ${slotName(r.to)}`;

export const createSortCarrier = (sort: {
  game: Game;
  reader: BoardReader;
  log: StationLog;
  now: () => number;
  /** What the log lines start with. */
  name: "sort" | "organize";
  onResend?: (resend: Resend) => void;
}) => {
  const { log, now, name } = sort;
  let taken = 0;
  let replans = 0;
  /** Plans that ended on a Swap swapped back, since a drag last stayed. */
  let swappedBack = 0;
  let areSwaps = true;
  let startedAt: number | null = null;
  /** The last resend of each drag that needed one, over all the plans. */
  const resends: Resend[] = [];
  return {
    /** Carries one plan out from the Board as read. Stops the Run when
     *  `SWAPPED_BACK_PLANS_LIMIT` in a row end on a Swap swapped back. */
    carry: async (
      steps: readonly CarriedStep[],
      read: BoardRead
    ): Promise<CarryOutcome> => {
      startedAt ??= now();
      areSwaps &&= steps.every((s) => s.kind === "swap");
      const outcome = await carryOut(
        steps,
        read,
        sort.game,
        sort.reader,
        () => {},
        {
          now,
          sends: SORT_SENDS_LIMIT,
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
      taken += outcome.moves;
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
    },
    /** Logs what the whole sort took; nothing when it sent no drag. */
    end: (): void => {
      if (startedAt === null) {
        return;
      }
      const again =
        resends.length === 0
          ? "none sent again"
          : `${resends.length} sent again: ${resends.map((r) => `${dragText(r)} (${r.send} sends)`).join(", ")}`;
      log(
        "info",
        `${name} — ${plural(taken, areSwaps ? "Swap" : "Move/Swap")} in ${((now() - startedAt) / 1000).toFixed(1)} s, ${again}${replans === 0 ? "" : `; ${plural(replans, "re-plan")}`}`
      );
    },
  };
};
