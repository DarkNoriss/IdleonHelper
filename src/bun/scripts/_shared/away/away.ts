import { GAME_MAPS } from "../../../../shared/research/world-map";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";

export type AwayLog = (level: "info" | "warn" | "error", msg: string) => void;

/** A Save for a change made now: the game writes one every few minutes. */
export const NEWER_SAVE_MS = CLOUD_WRITE_INTERVAL_MS + 60_000;

export const mapName = (map: number): string =>
  GAME_MAPS.get(map)?.name ?? `map ${map}`;
