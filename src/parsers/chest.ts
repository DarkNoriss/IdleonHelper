import type { IdleonRawData } from "@/types/raw-json";
import { readArray, readNumber } from "./save-values";

/** How many of an item (the game's own name for it) lie in the storage chest,
 *  over all its slots. null when the Save lacks the chest.
 *  @see docs/game-data/research.md#the-storage-chest */
export const itemsInChest = (
  root: IdleonRawData,
  item: string
): number | null => {
  const items = readArray(root.ChestOrder);
  const amounts = readArray(root.ChestQuantity);
  if (items === null || amounts === null) {
    return null;
  }
  return items.reduce<number>(
    (count, name, slot) =>
      name === item ? count + (readNumber(amounts[slot]) ?? 0) : count,
    0
  );
};
