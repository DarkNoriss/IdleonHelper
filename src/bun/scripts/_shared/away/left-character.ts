import type { Stranded } from "./go-away";
import { createKeptStranded, type KeptStranded } from "./kept-stranded";

/** A character that a stopped Run left off its map. A Game restart does not
 *  forget it, so it is no memory of `createAfterRestart`: the game can come back
 *  with the character on the trip's map (ADR 0110). Go-away drops it when the
 *  character stands elsewhere. */
export const createLeftCharacter = (
  kept: KeptStranded = createKeptStranded(),
  /** The Queue item whose Run it is. */
  itemId: () => string = () => ""
) => ({
  get: kept.get,
  /** The Queue item whose Run left it. */
  itemId: kept.itemId,
  set: (now: Stranded | null): void => kept.set(now, itemId()),
});

export type LeftCharacter = ReturnType<typeof createLeftCharacter>;
