import type { Stranded } from "../../_shared/away/go-away";

/** A character that a stopped Run left off its map, while the app runs. */
export const createLeftCharacter = () => {
  let left: Stranded | null = null;
  return {
    get: (): Stranded | null => left,
    set: (now: Stranded | null): void => {
      left = now;
    },
    /** A restarted game puts the character on a map of its own. */
    forgetGame: (): void => {
      left = null;
    },
  } as const;
};

export type LeftCharacter = ReturnType<typeof createLeftCharacter>;
