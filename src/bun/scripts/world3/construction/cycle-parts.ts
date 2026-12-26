// What a Construction Cycle and a Hunt round both write down of the Save they
// started from, for the check of rate times time (#523).

import {
  cogSlotPrice,
  standingFlags,
} from "../../../../shared/construction/cog-slots";
import type {
  ConstructionCycleSummary,
  Fills,
} from "../../../../shared/construction/cycle-summary";
import type { ConstructionSave } from "../../../../types/construction-save";

export const flagsAtStart = (
  start: ConstructionSave,
  fills: Fills | null
): ConstructionCycleSummary["flags"] => {
  const filledOf = new Map(
    [...start.board, ...start.sideColumns].map(({ slot, filled }) => [
      slot,
      filled ?? 0,
    ])
  );
  return standingFlags(start).map((slot) => ({
    slot,
    filled: filledOf.get(slot)!,
    price: cogSlotPrice(slot),
    perHour: fills?.flags.find((one) => one.slot === slot)?.perHour ?? null,
  }));
};

export const savedAtStart = (
  start: ConstructionSave,
  fills: Fills | null
): ConstructionCycleSummary["saved"] => ({
  gameClock: start.daily.gameClock,
  buildings: start.buildSlots.flatMap((building) => {
    const one =
      typeof building === "number" ? start.buildings[building] : undefined;
    return one === undefined
      ? []
      : [
          {
            building: one.building,
            level: one.level,
            progress: one.progress,
            perHour:
              fills?.buildings.find((of) => of.building === building)
                ?.perHour ?? null,
          },
        ];
  }),
});
