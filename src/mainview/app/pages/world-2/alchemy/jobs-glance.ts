/**
 * What the Alchemy page shows of the Vials and of what is left to the player,
 * as plain rows out of the day's plan. Part of `readDay`, so it runs in the
 * worker with it (ADR 0014).
 */
import type { DayPlan } from "@/shared/alchemy/day-plan";
import { vialPrice } from "@/shared/alchemy/formulas";
import { type Kept, keptOf } from "@/shared/alchemy/materials";
import type { VialNotPaid } from "@/shared/alchemy/vial-jobs";
import { type Vial, VIALS } from "@/shared/alchemy/vials";
import type { AlchemyData } from "@/types/alchemy";

/** A found Vial below the highest level. */
export type VialRow = {
  vial: number;
  name: string;
  item: string;
  level: number;
  /** After the levels that would be bought today. */
  to: number;
  /** null when the Save does not say. */
  held: number | null;
  /** By the next level. `liquid` is 0 to 3. */
  takes: { material: number; liquid: number; liquidAmount: number };
  /** The part of the next level's items that may be taken, 0 to 1; null when
   *  it cannot be told. */
  share: number | null;
  /** Why it gets no more levels today. null at the highest one. */
  stops: VialNotPaid["why"] | null;
  /** The items missing for the first level that is not bought. */
  lacks: number | null;
};

export type VialsGlance = Pick<DayPlan["vials"], "state" | "because"> & {
  /** The closest to its next level first, the skipped ones last. */
  rows: VialRow[];
};

const heldOf = ({ storage }: AlchemyData, item: string): number | null =>
  // One the storage does not name is not held; null there cannot be read.
  storage === null ? null : item in storage ? (storage[item] ?? null) : 0;

export const readVials = (
  alchemy: AlchemyData,
  { state, because, levels, notPaid }: DayPlan["vials"],
  keep: Kept
): VialsGlance => {
  const rowOf = ({ vial, name, item, liquid }: Vial): VialRow[] => {
    const level = alchemy.vialLevels[vial] ?? null;
    const price = level === null ? null : vialPrice(level);
    if (level === null || price === null) {
      return [];
    }
    const bought = levels.filter((one) => one.vial.vial === vial);
    const to = level + bought.length;
    const held = heldOf(alchemy, item);
    const kept = keptOf(item, alchemy, keep);
    const free = held === null || kept === null ? null : held - kept;
    const spent = bought.reduce((sum, { material }) => sum + material, 0);
    const after = vialPrice(to);
    return [
      {
        vial,
        name,
        item,
        level,
        to,
        held,
        takes: {
          material: price.material,
          liquid,
          liquidAmount: price.liquid,
        },
        share:
          free === null
            ? null
            : Math.max(0, Math.min(1, free / price.material)),
        stops: notPaid.find((one) => one.vial.vial === vial)?.why ?? null,
        lacks:
          free === null || after === null
            ? null
            : Math.max(0, after.material - (free - spent)),
      },
    ];
  };
  const last = ({ stops }: VialRow) => Number(stops === "skipped");
  return {
    state,
    because,
    rows: VIALS.flatMap(rowOf).sort(
      (a, b) =>
        last(a) - last(b) ||
        (b.share ?? -1) - (a.share ?? -1) ||
        a.takes.material - b.takes.material
    ),
  };
};

/** The items a job would take if the storage had been opened once: until then
 *  the game never counts their stack. */
export const uncountedItems = (
  { uncountedStacks }: AlchemyData,
  { vials, attempts, normal }: DayPlan
): string[] => [
  ...new Set([
    ...vials.notPaid
      .filter(({ why }) => why === "stackNotCounted")
      .map(({ vial }) => vial.item),
    ...attempts.missing
      .filter(({ item }) => uncountedStacks?.includes(item))
      .map(({ item }) => item),
    ...normal.notBought
      .filter(({ why }) => why === "stackNotCounted")
      .flatMap(({ bubble }) => bubble.material?.item ?? []),
  ]),
];
