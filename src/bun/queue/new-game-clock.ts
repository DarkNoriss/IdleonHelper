import { clockOf } from "../save/game-clock";
import type { SaveHolder } from "../save/save-holder";

/**
 * Calls `then` once, at the first Save that the game wrote after this call
 * (ADR 0091). The view keeps the last Save over an app start and can send it
 * with a fresh `lastUpdated`, and what the server has first may be from before
 * too. So the first Save from the server only says where the game's clock was,
 * and one with a later clock counts. The PC's clock is not asked: the game's
 * can be hours behind it.
 */
export const onNewGameClock = (
  saves: Pick<SaveHolder, "onSave" | "onCleared">,
  then: () => void
): void => {
  let first: number | null = null;
  let isDone = false;
  // The player signed out: the next Save may be another account's.
  saves.onCleared(() => {
    first = null;
  });
  saves.onSave((snapshot) => {
    if (isDone || snapshot.fromCache) {
      return;
    }
    const clock = clockOf(snapshot);
    if (clock === null) {
      return;
    }
    if (first === null || clock < first) {
      first = clock;
    } else if (clock > first) {
      isDone = true;
      then();
    }
  });
};
