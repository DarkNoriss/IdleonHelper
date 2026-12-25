import type { Stranded } from "../../_shared/away/go-away";
import {
  createKeptStranded,
  type KeptStranded,
} from "../../_shared/away/kept-stranded";

/** A character that a stopped Run left off its map. */
export const createLeftCharacter = (
  kept: KeptStranded = createKeptStranded(),
  /** The Queue item whose Run it is. */
  itemId: () => string = () => ""
) => ({
  get: kept.get,
  /** The Queue item whose Run left it. */
  itemId: kept.itemId,
  set: (now: Stranded | null): void => kept.set(now, itemId()),
  /** A restarted game puts the character on a map of its own. */
  forgetGame: (): void => kept.set(null, ""),
});

export type LeftCharacter = ReturnType<typeof createLeftCharacter>;
