// The rate a Run read on the Research screen (#411), for as long as it holds:
// it is exact, so it goes before the one two Saves give.
import { agrees } from "@/shared/research/lens-job";
import { lensSum, type SavedAccount } from "@/shared/research/rules";
import type { ResearchRate } from "@/types/scripts";

export type ScreenRate = {
  perHour: number;
  multiplier: number;
  /** Epoch ms. */
  at: number;
  /** What it makes of a Save written since with other Lenses or Insight. */
  now: number | null;
};

/** null without one, or when it was read with another character. */
export const screenRate = (
  read: ResearchRate | null,
  saved: SavedAccount | null
): ScreenRate | null => {
  if (read === null || saved?.character !== read.character) {
    return null;
  }
  const { perHour, multiplier, at } = read;
  const now = multiplier * lensSum(saved.account).value;
  const isLater = saved.clock !== null && saved.clock * 1000 > at;
  return {
    perHour,
    multiplier,
    at,
    now: isLater && !agrees(now, perHour) ? now : null,
  };
};
