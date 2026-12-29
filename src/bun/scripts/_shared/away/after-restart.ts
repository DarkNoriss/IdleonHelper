// A Script that plays by what it saw in the game, after a Game restart (#457,
// #461): it forgets that, and does nothing before it has a Save the restarted
// game wrote.

import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { type AwayLog, NEWER_SAVE_MS } from "./away";

export type AfterRestartDeps = {
  /** What the Script remembers of the game: each forgets it. */
  memories: readonly { forgetGame: () => void }[];
  /** The newest Save the app has. */
  latest: () => SaveSnapshot | null;
};

export type RunDeps = { save: RunSave; now: () => number; log: AwayLog };

export const createAfterRestart = (deps: AfterRestartDeps) => {
  /**
   * Set while only a newer Save will do: the last game data that came from the
   * server before it was asked for. Null until there is some: how old the data
   * of the first Save to come is, nobody knows, so it is that one.
   */
  let needed: { old: { data: unknown } | null } | null = null;

  /** Whether the Save is one the game wrote since; the app also builds one
   *  again from the same game data (#411). */
  const isNew = (snapshot: SaveSnapshot | null): boolean => {
    if (needed === null) {
      return true;
    }
    if (snapshot === null || snapshot.fromCache) {
      return false;
    }
    const { data } = snapshot.save;
    if (needed.old === null) {
      needed.old = { data };
      return false;
    }
    // About 1 ms for a real Save.
    return !Bun.deepEquals(needed.old.data, data);
  };

  const nothingDone = `nothing done: no Save written since the game is back came in ${NEWER_SAVE_MS / 60_000} minutes`;

  /** What every Run does first: waits for the Save that is needed, if any.
   *  False when none came, and the Run ends there. */
  const hasNewSave = async ({ save, now, log }: RunDeps): Promise<boolean> => {
    if (needed === null) {
      return true;
    }
    const deadline = now() + NEWER_SAVE_MS;
    let snapshot = save.latest();
    if (!isNew(snapshot)) {
      log(
        "info",
        `wait for a Save written since the game is back, at most ${NEWER_SAVE_MS / 60_000} minutes: nothing is done before it`
      );
      do {
        snapshot = await save.waitForNewer(snapshot?.receivedAt ?? 0, {
          timeoutMs: Math.max(0, deadline - now()),
        });
        if (snapshot === null) {
          // The server's first one after an app start or a sign-in comes as
          // kept, and turns live without a new arrival (ADR 0007).
          snapshot = save.latest();
          if (!isNew(snapshot)) {
            log("warn", nothingDone);
            return false;
          }
        }
      } while (!isNew(snapshot));
    }
    needed = null;
    return true;
  };

  return {
    /** Another start of the game is in play. */
    gameRestarted: (): void => {
      for (const memory of deps.memories) {
        memory.forgetGame();
      }
      const latest = deps.latest();
      needed = {
        old:
          latest === null || latest.fromCache
            ? null
            : { data: latest.save.data },
      };
    },

    hasNewSave,

    /** The same for a Run that must not end as completed with nothing done. */
    needNewSave: async (deps: RunDeps): Promise<void> => {
      if (!(await hasNewSave(deps))) {
        throw new Error(nothingDone);
      }
    },
  } as const;
};
