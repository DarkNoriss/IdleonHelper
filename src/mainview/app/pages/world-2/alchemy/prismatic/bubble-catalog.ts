import { BUBBLES, bubbleAt } from "@/shared/alchemy/bubbles";
import type { BubbleRef } from "@/types/alchemy";

const NAME_INDEX = Map.groupBy(BUBBLES, ({ name }) => name);

export const getBubbleByFlatIndex = (flatIndex: number): BubbleRef | null =>
  bubbleAt(flatIndex);

export type NameResolution = {
  ref: BubbleRef | null;
  ambiguous: boolean;
};

// Resolve a curated PRISMATIC_ORDER entry by display name.
// Unique name -> { ref, ambiguous: false }
// Multiple cauldrons share the name (e.g. "Essence Boost") -> { ref: null, ambiguous: true }
//   The user must disambiguate; the page surfaces a warning.
// Unknown -> { ref: null, ambiguous: false }
export function resolveBubbleByName(name: string): NameResolution {
  const matches = NAME_INDEX.get(name) ?? [];
  if (matches.length === 0) {
    return { ref: null, ambiguous: false };
  }
  if (matches.length === 1) {
    return { ref: matches[0]!, ambiguous: false };
  }
  return { ref: null, ambiguous: true };
}
