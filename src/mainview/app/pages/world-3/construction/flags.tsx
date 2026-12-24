// What the Flags row opens to: every locked Cog slot.
import { cn } from "@/lib/utils";
import { placeText } from "@/shared/construction/place-words";
import { BOARD_PLACES } from "@/shared/construction/rules";
import { timeToOpen } from "./cog-words";
import { nothingToFill, unreadText } from "./flags-words";
import type { ConstructionGlance } from "./glance";
import { newBoard, withPlannedHours } from "./plan-words";
import type { BoardPlanState } from "./use-board-plan";
import {
  amount,
  filledText,
  SIDE_COLUMNS_LOCKED,
  SIDE_COLUMNS_UNKNOWN,
} from "./words";

export const FlagsDetail = ({
  glance,
  plan,
}: {
  glance: ConstructionGlance;
  plan: BoardPlanState;
}) => {
  const board = newBoard(plan);
  const planned = board ? withPlannedHours(glance, board) : null;
  const waits = plan.kind === "planning";
  const head = [
    "place",
    "price",
    "filled",
    "opens",
    ...(planned || waits ? ["with the plan"] : []),
  ];
  const { atLeast, locks, sideColumnsOpen, unreadLocks } = glance;
  const nothing = nothingToFill(glance);
  const notes = [
    nothing === null
      ? ""
      : `${nothing}${locks.length === 0 ? ", so Flags have nothing left to fill" : ""}`,
    unreadLocks.length > 0
      ? `${unreadText(glance)}. They are not in this list, and the others may take longer for them`
      : "",
    sideColumnsOpen === false &&
    locks.some(({ place }) => place >= BOARD_PLACES)
      ? SIDE_COLUMNS_LOCKED
      : "",
    sideColumnsOpen === null ? SIDE_COLUMNS_UNKNOWN : "",
    locks.some(({ hours }) => hours !== null)
      ? `The times go by today's Flaggy rate${planned ? ", and beside them by that of the plan for the Cog board" : ""}, with the Flags on the cheapest places and moved on at once when full`
      : "",
    atLeast.flaggyRate && locks.length > 0
      ? "A part of the Flaggy rate is unknown, so they are the longest it can take"
      : "",
  ].filter((note) => note !== "");
  return (
    <div className="flex flex-col gap-2 font-mono text-[11px] text-text-dim">
      {notes.map((note) => (
        <p key={note}>{note}.</p>
      ))}
      {locks.length > 0 && (
        <div className="max-h-[420px] overflow-y-auto">
          <table className="w-full">
            <thead>
              <tr className="text-left text-[10px] text-text-muted">
                {head.map((title) => (
                  <th className="font-normal" key={title}>
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {locks.map((lock, i) => (
                <tr
                  className="border-t border-border-soft"
                  data-full={lock.full ? "" : undefined}
                  data-slot={lock.slot}
                  key={lock.slot}
                >
                  <td className="py-1 text-foreground">
                    {placeText(lock.place)}
                    {lock.hasFlag && (
                      <span className="text-success"> ⚑ Flag</span>
                    )}
                  </td>
                  <td>{amount(lock.price)}</td>
                  <td className={cn(lock.full && "font-bold text-warn")}>
                    {lock.full ? "full" : filledText(lock.filled, lock.price)}
                  </td>
                  <td>{timeToOpen(glance, lock)}</td>
                  {planned ? (
                    <td className="text-foreground">
                      {timeToOpen(planned, planned.locks[i]!)}
                    </td>
                  ) : (
                    waits && <td>planning…</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
