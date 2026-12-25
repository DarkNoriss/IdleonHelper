import type { QueueItem } from "@/types/scripts";

type QueueChipProps = {
  item: QueueItem;
  /** Its place in line, from 1. */
  place: number;
  onRemove: (item: QueueItem) => void;
};

/** One waiting Queue item with its ×. */
export const QueueChip = ({ item, place, onRemove }: QueueChipProps) => (
  <div className="flex items-center gap-1.5 rounded-[3px] border border-border-soft bg-surface px-1.5 py-0.5 text-[10px] text-text-dim">
    <span className="text-text-muted">{place}</span>
    <span className="max-w-[120px] truncate">{item.scriptName}</span>
    {item.waitsForSave && (
      <span className="text-text-muted">waits for a new Save</span>
    )}
    <button
      aria-label={`remove ${item.scriptName}`}
      className="cursor-pointer border-none bg-transparent p-0 font-mono text-[10px] leading-none text-text-muted hover:text-destructive"
      onClick={() => onRemove(item)}
      type="button"
    >
      ×
    </button>
  </div>
);

type WaitingItemsProps = {
  items: readonly QueueItem[];
  onRemove: (item: QueueItem) => void;
};

/** The dock's row while nothing runs: all that waits, or that nothing does. */
export const WaitingItems = ({ items, onRemove }: WaitingItemsProps) =>
  items.length === 0 ? (
    <div className="font-mono text-[10.5px] text-text-muted">
      <span className="text-primary">$</span> queue is empty — pick a script
      from the sidebar and press start
    </div>
  ) : (
    <div className="flex max-h-[80px] flex-1 flex-wrap items-center gap-1 overflow-y-auto py-1">
      <span className="mr-1 text-[10px] text-text-muted">waiting</span>
      {items.map((item, i) => (
        <QueueChip
          item={item}
          key={item.itemId}
          onRemove={onRemove}
          place={i + 1}
        />
      ))}
    </div>
  );
