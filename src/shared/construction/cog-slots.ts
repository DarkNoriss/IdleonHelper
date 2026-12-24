/**
 * The locked Cog slots: what each costs, when it opens, and where the Flags
 * belong. A slot is an index of `FlagU`: 0 to 95 on the Cog board, 96 to 119
 * in the Side columns.
 * @see docs/game-data/construction.md#flags
 */
import type { ConstructionSave } from "@/types/construction-save";
import { BOARD_PLACES, COLUMNS, ROWS } from "./rules";

export const FLAGS = 4;

export type LockedCogSlot = {
  slot: number;
  /** Where a Cog on it lies in `CogO`. */
  place: number;
  price: number;
  /** What Flags have put in. It can be above the price: a full slot opens
   *  only while the Cog tab is open. */
  filled: number;
  /** Whether a Flag may stand there. Not in a Side column that is not
   *  unlocked, or of which that is unknown. */
  takesFlag: boolean;
};

/** The top left quarter of the Cog board, from the edge. The 4 by 4 places in
 *  the middle have a price too, but are open from the start. */
const QUARTER = [
  [2.5e8, 5e7, 1.75e7, 300_000, 100_000, 31_250],
  [5e7, 1e6, 187_500, 8750, 1500, 625],
  [1.75e7, 312_500, 15_000, 225, 25, 25],
  [2.5e6, 50_000, 3250, 100, 25, 25],
] as const;

export const cogSlotPrice = (slot: number): number => {
  if (slot >= BOARD_PLACES) {
    const n = slot - BOARD_PLACES;
    return 5e6 * (1 + Math.min(9, 9 * n) + Math.max(0, 10 * (n - 1))) * 4 ** n;
  }
  const column = slot % COLUMNS;
  const row = Math.floor(slot / COLUMNS);
  return QUARTER[Math.min(row, ROWS - 1 - row)]![
    Math.min(column, COLUMNS - 1 - column)
  ]!;
};

/** Every locked Cog slot in the order the Flags take them: the cheapest
 *  first, and of one price the fullest, then the one with a Flag on it. One
 *  whose lock cannot be read is left out. */
export const lockedCogSlots = (save: ConstructionSave): LockedCogSlot[] => {
  const flagged = new Set(save.flags);
  return [...save.board, ...save.sideColumns]
    .flatMap(({ slot, place, open, filled }) =>
      open === false && filled !== null
        ? [
            {
              slot,
              place,
              price: cogSlotPrice(slot),
              filled,
              takesFlag: slot < BOARD_PLACES || save.sideColumnsOpen === true,
            },
          ]
        : []
    )
    .sort(
      (a, b) =>
        a.price - b.price ||
        b.filled - a.filled ||
        Number(flagged.has(b.slot)) - Number(flagged.has(a.slot)) ||
        a.slot - b.slot
    );
};

/** The Cog slots the Flags belong on, at most 4, the cheapest first. */
export const flagSlots = (save: ConstructionSave): number[] =>
  lockedCogSlots(save)
    .filter(({ takesFlag }) => takesFlag)
    .slice(0, FLAGS)
    .map(({ slot }) => slot);

/** The locked Cog slots with a Flag on them now. */
export const standingFlags = (save: ConstructionSave): number[] => {
  const flagged = new Set(save.flags);
  return lockedCogSlots(save)
    .filter(({ slot }) => flagged.has(slot))
    .map(({ slot }) => slot);
};

/** Hours with a Flag on it from now on. */
export const hoursToOpen = (
  { price, filled }: Pick<LockedCogSlot, "price" | "filled">,
  /** What a Flag there gains an hour: `CogBoard.flagRate`. */
  rate: number
): number => (filled >= price ? 0 : (price - filled) / rate);

/** Hours from now until each Cog slot opens, by slot, when the Flags stand on
 *  the first of the list and a full one moves on to the next at once. The
 *  rates stay as they are. A slot that takes no Flag is left out. */
export const openingHours = (
  slots: readonly LockedCogSlot[],
  rateAt: (slot: number) => number
): Map<number, number> => {
  const free = Array.from({ length: FLAGS }, () => 0);
  return new Map(
    slots
      .filter(({ takesFlag }) => takesFlag)
      .map((slot) => {
        const flag = free.indexOf(Math.min(...free));
        free[flag]! += hoursToOpen(slot, rateAt(slot.slot));
        return [slot.slot, free[flag]!];
      })
  );
};
