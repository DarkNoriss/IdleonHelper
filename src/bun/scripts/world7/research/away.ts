// A Script that takes the active character off its map and brings it back
// (ADR 0055): sure of the map before it leaves, with AUTO as it was. The
// Observation trip and the modes on the Research screen share it.

import { errorMessage } from "../../../../shared/error-message";
import { GAME_MAPS } from "../../../../shared/research/world-map";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { readAuto, setAuto } from "../../game-nav/auto";
import {
  isOnMap,
  selectMap,
  teleportTo,
  type Teleporter,
} from "../../game-nav/teleport";

export type AwayLog = (level: "info" | "warn" | "error", msg: string) => void;

/** A Save for a change made now: the game writes one every few minutes. */
export const NEWER_SAVE_MS = CLOUD_WRITE_INTERVAL_MS + 60_000;

/** A character that died gets up within ten minutes (game code, #394). */
const HOME_TRIES = 25;
/** A game or backend that is gone does not come back by waiting. */
const HOME_ERRORS = 3;
const HOME_RETRY_MS = 30_000;
const AUTO_CLICKS = 3;
/** How long the button may take to show a click. Seen live (#411): two clicks
 *  did not show within half a second. */
const AUTO_SHOWS_MS = 2000;
const AUTO_POLL_MS = 150;

export const mapName = (map: number): string =>
  GAME_MAPS.get(map)?.name ?? `map ${map}`;

export type Home = {
  map: number;
  /** The world map can teleport there. */
  hasPoint: boolean;
};

/** The map to come back to, confirmed on the world map; null when the Save is
 *  old and no newer one came. */
export const findHome = async ({
  teleporter,
  log,
  savedMap,
  newerSave,
}: {
  teleporter: Teleporter;
  log: AwayLog;
  /** The character's map in the Save; null when it is not known. */
  savedMap: () => number | null;
  /** Waits for a newer Save; false when none came or it does not read. */
  newerSave: () => Promise<boolean>;
}): Promise<Home | null> => {
  for (let tries = 0; ; tries++) {
    const map = savedMap();
    if (map === null) {
      return null;
    }
    const hasPoint = Boolean(GAME_MAPS.get(map)?.point);
    const seen = hasPoint ? await selectMap(teleporter, map) : "closed";
    await teleporter.clearScreen();
    if (seen === "current") {
      return { map, hasPoint };
    }
    if (seen === "closed" && (await isOnMap(teleporter, map))) {
      return { map, hasPoint: false };
    }
    if (tries > 0) {
      return null;
    }
    log(
      "info",
      `the character is not on ${mapName(map)}, where the Save has it: the Save is old, wait for a newer one`
    );
    if (!(await newerSave())) {
      return null;
    }
  }
};

/** Sets AUTO and looks that it is so. A click switches AUTO over, and the
 *  button may show it late: another click too soon would undo the first. */
export const keepAuto = async (
  { game, wait, now }: Pick<Teleporter, "game" | "wait" | "now">,
  state: "on" | "off"
): Promise<void> => {
  if ((await readAuto(game)) === state) {
    return;
  }
  for (let clicks = 0; clicks < AUTO_CLICKS; clicks++) {
    await setAuto(state, game);
    const end = now() + AUTO_SHOWS_MS;
    do {
      await wait(AUTO_POLL_MS);
      if ((await readAuto(game)) === state) {
        return;
      }
    } while (now() < end);
  }
  throw new Error(
    `AUTO could not be turned ${state}: ${AUTO_CLICKS} clicks did not show`
  );
};

/** Teleports the character back. When it cannot be brought, sets AUTO as it
 *  was and throws. */
export const bringBack = async (
  teleporter: Teleporter,
  log: AwayLog,
  { to, from, auto }: { to: number; from: number; auto: "on" | "off" }
): Promise<void> => {
  let errors = 0;
  const isBack = async (): Promise<boolean> => {
    try {
      const result = await teleportTo(teleporter, to);
      return (
        result === "here" ||
        (result === "arrived" && (await isOnMap(teleporter, to)))
      );
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        throw error;
      }
      errors++;
      log("warn", `the way home failed: ${errorMessage(error)}`);
      return false;
    }
  };
  for (let tries = 1; !(await isBack()); tries++) {
    if (tries >= HOME_TRIES || errors >= HOME_ERRORS) {
      const autoNow = await keepAuto(teleporter, auto).then(
        () => `AUTO is ${auto} again`,
        (error: unknown) => {
          if (error instanceof OperationCancelledError) {
            throw error;
          }
          return errorMessage(error);
        }
      );
      throw new Error(
        `the character could not be brought back to ${mapName(to)}: it is on ${mapName(from)}, and ${autoNow}`
      );
    }
    log("warn", `not back on ${mapName(to)} yet: try again`);
    await teleporter.wait(HOME_RETRY_MS);
  }
  log("info", `the character is on ${mapName(to)}`);
};
