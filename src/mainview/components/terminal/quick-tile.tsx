import { Tooltip } from "@base-ui/react/tooltip";
import type { TileIcon } from "./tile-icons";

/** A small icon beside a tile's name, and what hovering the tile says. */
export type TileMark = { icon: TileIcon; hint: string };

type QuickTileProps = {
  label: string;
  desc: string;
  mark?: TileMark | undefined;
  onClick: () => void;
};

const TILE =
  "cursor-pointer rounded-[4px] border border-border-soft bg-surface px-2.5 py-2 text-left font-mono transition-colors hover:bg-surface-hi";

export const QuickTile = ({ label, desc, mark, onClick }: QuickTileProps) => {
  const Icon = mark?.icon;
  const content = (
    <>
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-foreground">
        <span>
          <span className="text-primary">❯</span> {label}
        </span>
        {Icon && <Icon />}
      </div>
      <div className="mt-0.5 text-[10px] text-text-muted">{desc}</div>
    </>
  );
  if (!mark) {
    return (
      <button className={TILE} onClick={onClick} type="button">
        {content}
      </button>
    );
  }
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        aria-description={mark.hint}
        className={TILE}
        onClick={onClick}
        type="button"
      >
        {content}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner align="center" side="top" sideOffset={6}>
          <Tooltip.Popup className="z-40 rounded-[4px] border border-border bg-panel px-2.5 py-[7px] font-mono text-[10px] leading-[1.55] text-foreground shadow-[0_8px_22px_rgba(0,0,0,0.55)]">
            {mark.hint}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
};
