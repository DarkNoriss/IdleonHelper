// A Script that takes the active character off its map and brings it back
// (ADR 0055): sure of the map before it leaves, with AUTO as it was. The
// Observation trip and the modes on the Research screen share it.

import { GAME_MAPS } from "../../../../shared/research/world-map";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import type { Game } from "../../../game/game";
import { readAuto, setAuto } from "../../game-nav/auto";
import {
  isOnMap,
  selectMap,
  teleportTo,
  type Traveller,
} from "../../game-nav/teleport";

export type AwayLog = (level: "info" | "warn" | "error", msg: string) => void;

/** A Save for a change made now: the game writes one every few minutes. */
export const NEWER_SAVE_MS = CLOUD_WRITE_INTERVAL_MS + 60_000;

/** A character that died gets up within ten minutes. */
const HOME_TRIES = 25;
const HOME_RETRY_MS = 30_000;
const AUTO_TRIES = 3;
const AUTO_SETTLE_MS = 500;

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
  traveller,
  log,
  savedMap,
  newerSave,
}: {
  traveller: Traveller;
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
    const seen = hasPoint ? await selectMap(traveller, map) : "closed";
    await traveller.clearScreen();
    if (seen === "current") {
      return { map, hasPoint };
    }
    if (seen === "closed" && (await isOnMap(traveller, map))) {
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

/** Teleports the character back; throws when it cannot be brought. */
export const bringBack = async (
  traveller: Traveller,
  log: AwayLog,
  { to, from }: { to: number; from: number }
): Promise<void> => {
  for (let tries = 1; ; tries++) {
    const result = await teleportTo(traveller, to);
    if (
      result === "here" ||
      (result === "arrived" && (await isOnMap(traveller, to)))
    ) {
      break;
    }
    if (tries >= HOME_TRIES) {
      throw new Error(
        `the character could not be brought back to ${mapName(to)}: it is on ${mapName(from)}`
      );
    }
    log("warn", `not back on ${mapName(to)} yet: try again`);
    await traveller.wait(HOME_RETRY_MS);
  }
  log("info", `the character is on ${mapName(to)}`);
};

/** Sets AUTO and looks that it is so. */
export const keepAuto = async (
  { game, wait }: { game: Game; wait: (ms: number) => Promise<void> },
  state: "on" | "off"
): Promise<void> => {
  for (let tries = 0; tries < AUTO_TRIES; tries++) {
    if ((await readAuto(game)) === state) {
      return;
    }
    await setAuto(state, game);
    await wait(AUTO_SETTLE_MS);
  }
  if ((await readAuto(game)) !== state) {
    throw new Error(`AUTO could not be turned ${state}`);
  }
};
