// Whether an unfinished Minehead game stands (ADR 0075). While one does, no
// other screen opens and a click can open a tile, so every Script that clears
// the screen looks for one first and sends no input when it stands.

import type { Game } from "../../game/game";
import { isGameStanding } from "../world7/minehead/game-screen";

/** Ends the Run without input. */
export class UnfinishedGameStands extends Error {
  constructor(readonly isSure: boolean) {
    super(
      isSure
        ? "an unfinished Minehead game stands, and nothing else works before it is played to its end: no input was sent. Finish it on the Minehead page"
        : "it cannot be told whether an unfinished Minehead game stands, so no input was sent"
    );
    this.name = "UnfinishedGameStands";
  }
}

export type LookDeps = {
  game: Pick<Game, "readSlots">;
  wait: (ms: number) => Promise<void>;
  now: () => number;
};

/** While a screen opens or closes nothing is at its place. */
const TELLS_MS = 3000;
const POLL_MS = 150;

/** Asks again for a while when it cannot be told; then null. */
export const lookForGame = async ({
  game,
  wait,
  now,
}: LookDeps): Promise<boolean | null> => {
  const deadline = now() + TELLS_MS;
  for (;;) {
    const isLast = now() >= deadline;
    const stands = await isGameStanding(game);
    if (stands !== null || isLast) {
      return stands;
    }
    await wait(POLL_MS);
  }
};

/**
 * Throws when an unfinished game stands, and when that cannot be told: that is
 * never taken for "none".
 * @param saw - Told what was seen for certain.
 */
export const refuseInGame = async (
  deps: LookDeps,
  saw: (stands: boolean) => void
): Promise<void> => {
  const stands = await lookForGame(deps);
  if (stands !== null) {
    saw(stands);
  }
  if (stands !== false) {
    throw new UnfinishedGameStands(stands === true);
  }
};
