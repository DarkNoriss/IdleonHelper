/** What may be taken from the storage: never what is kept of an item. */
import type { AlchemyData } from "@/types/alchemy";

export type Materials = {
  storage: AlchemyData["storage"];
  uncountedStacks: readonly string[] | null;
  /** Of Refinery salts 1 to 6, what the dearest next Building level takes. */
  buildingSalts: readonly (number | null)[];
};

/** What the player keeps, by the game's own item name. */
export type Kept = Readonly<Record<string, number>>;

export type TakingStops =
  | "tooLittleMaterial"
  /** Storage must be opened once, or the game never counts the stack. */
  | "stackNotCounted"
  /** The Save does not prove it. */
  | "unknown";

/** The game counts a stack from here on. */
const COUNTED_FROM = 1e7;

const saltPlace = (item: string): number | null => {
  const [, number] = /^Refinery([1-6])$/.exec(item) ?? [];
  return number === undefined ? null : Number(number) - 1;
};

/** What must stay of an item; null when the Save does not say. */
export const keptOf = (
  item: string,
  { buildingSalts }: Materials,
  keep: Kept
): number | null => {
  const wished = keep[item] ?? 0;
  const place = saltPlace(item);
  if (place === null) {
    return wished;
  }
  const forBuildings = buildingSalts[place] ?? null;
  return forBuildings === null ? null : Math.max(wished, forBuildings);
};

/** Why `amount` of an item may not be taken; null when it may. */
export const takingStops = (
  item: string,
  amount: number,
  materials: Materials,
  keep: Kept
): TakingStops | null => {
  const { storage, uncountedStacks } = materials;
  const held = storage === null ? null : storage[item];
  const kept = keptOf(item, materials, keep);
  if (held === null || kept === null) {
    return "unknown";
  }
  // Not in the storage: the chest does not hold it.
  if (held === undefined || held - kept < amount) {
    return "tooLittleMaterial";
  }
  if (held >= COUNTED_FROM) {
    if (uncountedStacks === null) {
      return "unknown";
    }
    if (uncountedStacks.includes(item)) {
      return "stackNotCounted";
    }
  }
  return null;
};

/** The storage without `amount` of an item. */
export const without = (
  storage: AlchemyData["storage"],
  item: string,
  amount: number
): AlchemyData["storage"] => ({
  ...storage,
  [item]: (storage?.[item] ?? 0) - amount,
});
