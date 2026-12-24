// A Script that leaves the character's map, after a Game restart (#457, #461):
// it forgets what it saw in the game, does nothing before it has a Save the
// restarted game wrote, and first brings home a character that a cut-off Run
// left on its way.

import { errorMessage } from "../../../../shared/error-message";
import { openWorlds } from "../../../../shared/research/trip";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import type { CharacterBack } from "../../define-script";
import { keepAuto } from "../../game-nav/auto";
import type { Teleporter } from "../../game-nav/teleport";
import { type AwayLog, bringBack, NEWER_SAVE_MS } from "./away";
import {
  type BackFromBefore,
  createWayHomes,
  leftText,
  type WayHome,
} from "./way-home";

export type AfterRestartDeps = {
  /** What the Script remembers of the game: each forgets it. */
  memories: readonly { forgetGame: () => void }[];
  /** The newest Save the app has. */
  latest: () => SaveSnapshot | null;
  queue: () => readonly { itemId: string }[];
  log: AwayLog;
  /** The active character and where it is by a Save, or why it is not known. */
  savedOf: (
    snapshot: SaveSnapshot
  ) => { character: number; whereabouts: Whereabouts } | string;
};

export type RunDeps = Pick<Teleporter, "game" | "wait" | "now"> & {
  /** Closes whatever is open: cut off by a stall, the Run can have left the
   *  Script's own screen open. */
  clearScreen: Teleporter["clearScreen"];
  save: RunSave;
  log: AwayLog;
};

export const createAfterRestart = (deps: AfterRestartDeps) => {
  const ways = createWayHomes(deps.queue);
  /**
   * Set while only a newer Save will do: the last game data that came from the
   * server before it was asked for. Null until there is some: how old the data
   * of the first Save to come is, nobody knows, so it is that one.
   */
  let needed: { old: { data: unknown } | null } | null = null;

  const needNewSave = (): void => {
    const latest = deps.latest();
    needed = {
      old:
        latest === null || latest.fromCache ? null : { data: latest.save.data },
    };
  };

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

  /** Waits for the Save that is needed, if any; false when none came. */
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
          // The server can confirm one from the cache without a new arrival.
          snapshot = save.latest();
          if (!isNew(snapshot)) {
            return false;
          }
        }
      } while (!isNew(snapshot));
    }
    needed = null;
    return true;
  };

  /** The map the character was brought to; null when it is not the one that
   *  was left, or the Save does not say. */
  const bringHome = async (
    run: RunDeps,
    way: WayHome
  ): Promise<number | null> => {
    const { save, log } = run;
    const latest = save.latest();
    const saved = latest === null ? "there is no Save" : deps.savedOf(latest);
    if (typeof saved === "string") {
      throw new Error(`the character cannot be brought back: ${saved}`);
    }
    if (way.character !== null && saved.character !== way.character) {
      log("warn", `another character is in play, so ${leftText(way)}`);
      return null;
    }
    log(
      "info",
      `the last Run was cut off, and ${leftText(way)}. Bring it back`
    );
    const teleporter: Teleporter = {
      ...run,
      worlds: openWorlds(saved.whereabouts),
    };
    await bringBack(teleporter, log, {
      to: way.end,
      from: saved.whereabouts.currentMap ?? way.end,
      auto: way.auto,
    });
    await keepAuto(teleporter, way.auto);
    return way.end;
  };

  return {
    /** Another start of the game is in play. */
    gameRestarted: (): void => {
      for (const memory of deps.memories) {
        memory.forgetGame();
      }
      needNewSave();
    },

    characterBack: (character: CharacterBack): void => {
      if (character === "other") {
        for (const way of ways.drop()) {
          deps.log(
            "warn",
            `the Queue goes on with another character, and ${leftText(way)}`
          );
        }
      } else if (character === "unknown" && ways.isKept()) {
        // A way home is only for the character that left: a new Save names
        // the one in play. Also after a stall, in which nothing is forgotten.
        needNewSave();
      }
    },

    cutOff: ways.cutOff,

    keepsWayHome: ways.isKept,

    /**
     * What every Run does before its mode. Null when the Run ends here: no
     * Save of the restarted game came. Else what the mode has to know.
     */
    beforeMode: async (
      itemId: string,
      run: RunDeps
    ): Promise<BackFromBefore | null> => {
      const { log } = run;
      const way = ways.take(itemId);
      const wayHome = ways.ofRun(itemId);
      try {
        if (!(await hasNewSave(run))) {
          log(
            "warn",
            `nothing done: no Save written since the game is back came in ${NEWER_SAVE_MS / 60_000} minutes${way === null ? "" : `, and ${leftText(way)}`}`
          );
          return null;
        }
        if (way === null) {
          return { wayHome };
        }
        const broughtTo = await bringHome(run, way);
        wayHome.back();
        return broughtTo === null ? { wayHome } : { wayHome, broughtTo };
      } catch (error) {
        if (way !== null) {
          log(
            "warn",
            `${error instanceof OperationCancelledError ? "stopped" : errorMessage(error)}: ${leftText(way)}`
          );
        }
        throw error;
      }
    },
  } as const;
};
