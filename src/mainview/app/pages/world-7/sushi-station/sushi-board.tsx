import { useState } from "react";
import { SmBtn } from "@/components/terminal/sm-btn";
import { cn } from "@/lib/utils";
import { type Board, slotName } from "@/shared/sushi/board";
import { FIRE, fireName, PLATE } from "@/shared/sushi/optimizer";

const FIRE_COLOR: Readonly<Record<number, string>> = {
  [FIRE.charcoal]: "#e07a3a",
  [FIRE.barium]: "#6fcf6a",
  [FIRE.copper]: "#5aa7e8",
  [FIRE.lithium]: "#e87ac8",
  [FIRE.potassium]: "#a87ae8",
};

const PLATE_BORDER: Readonly<Record<number, string>> = {
  [PLATE.hot]: "#e05a5a",
  [PLATE.cold]: "#5ab4e0",
  [PLATE.milktoast]: "#e8dcb0",
};

const PLATE_NAME: Readonly<Record<number, string>> = {
  [PLATE.regular]: "regular",
  [PLATE.hot]: "Hot",
  [PLATE.cold]: "Cold",
  [PLATE.milktoast]: "Milktoast",
};

const Grid = ({
  board,
  outline,
}: {
  board: Board;
  outline: ReadonlySet<number>;
}) => (
  <div className="inline-block rounded-[5px] border border-border bg-panel p-2">
    <div className="grid grid-cols-15 gap-[3px]">
      {board.fires.map((f, column) => (
        <div
          className="h-[6px] rounded-sm"
          data-fire-column={column}
          key={`f${column}`}
          style={{ background: FIRE_COLOR[f] ?? "transparent" }}
          title={`column ${column + 1}: ${f === FIRE.none ? "no Fire" : `${fireName(f)} Fire`}`}
        />
      ))}
      {board.positions.map((p, at) => (
        <div
          className={cn(
            "flex h-[30px] w-[30px] items-center justify-center rounded-[3px] border font-mono text-[10px]",
            p.kind === "locked"
              ? "border-transparent bg-black/40"
              : "border-border bg-surface",
            outline.has(at) &&
              "outline-2 outline-offset-1 outline-amber outline-dashed"
          )}
          data-position={at}
          key={at}
          style={
            p.kind === "slot" && PLATE_BORDER[p.plate]
              ? { borderColor: PLATE_BORDER[p.plate] }
              : undefined
          }
          title={
            p.kind === "locked"
              ? "locked position"
              : `${slotName(at)}: ${PLATE_NAME[p.plate] ?? "regular"} Plate${
                  p.sushi === null
                    ? ", empty"
                    : p.sushi === "unreadable"
                      ? ", Unreadable"
                      : `, Tier ${p.sushi}`
                }`
          }
        >
          {p.kind === "slot" && typeof p.sushi === "number" ? p.sushi : ""}
          {p.kind === "slot" && p.sushi === "unreadable" ? "?" : ""}
        </div>
      ))}
    </div>
  </div>
);

type SushiBoardProps = {
  now: Board;
  /** Null while Auto's next steps are still being planned. */
  parked: Board | null;
  changed: readonly number[];
};

/**
 * The 15 x 8 Board (#219): Fires on top, Plates as borders, with a "board
 * now / parked layout" toggle; the parked layout outlines the Slots that
 * change.
 */
export const SushiBoard = ({ now, parked, changed }: SushiBoardProps) => {
  const [picked, setShow] = useState<"now" | "parked">("now");
  const show = parked === null ? "now" : picked;
  const outline = new Set(show === "parked" ? changed : []);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
        <SmBtn onClick={() => setShow("now")} primary={show === "now"}>
          board now
        </SmBtn>
        {parked === null ? (
          <span className="text-text-muted">parked layout: planning…</span>
        ) : (
          <SmBtn onClick={() => setShow("parked")} primary={show === "parked"}>
            parked layout ({changed.length} Slots change)
          </SmBtn>
        )}
        <span className="text-text-muted">
          {show === "now"
            ? "from the Save"
            : "after Auto's next steps: Slot moves, Fires, Burst and park"}
        </span>
      </div>
      <Grid
        board={show === "parked" && parked !== null ? parked : now}
        outline={outline}
      />
      <div className="flex flex-wrap gap-3 font-mono text-[9.5px] text-text-muted">
        <span>top bar: Fire per column</span>
        <span style={{ color: PLATE_BORDER[PLATE.hot] }}>■ Hot</span>
        <span style={{ color: PLATE_BORDER[PLATE.cold] }}>■ Cold</span>
        <span style={{ color: PLATE_BORDER[PLATE.milktoast] }}>
          ■ Milktoast
        </span>
        <span className="text-amber">┅ changes when parked</span>
      </div>
    </div>
  );
};
