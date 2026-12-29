/**
 * The Cook Script's overlay of its own on-screen-confirmed upgrade purchases (#239,
 * spec #227): the Save lags the game, and its `lastUpdated` is not the game's
 * write time (#224), so a purchase seen on screen is laid over the Save's
 * levels until a Save shows it, or until a Save received more than one
 * cloud-write interval after it still disagrees; then the Save wins.
 */
import { CLOUD_WRITE_INTERVAL_MS } from "../save-lag";
import { upgradeName } from "./upgrades";

export type OverlaySave = {
  /** Upgrade levels by id (`Sushi[2]`). */
  readonly levels: readonly number[];
  /** When the Save reached the app (`SaveSnapshot.receivedAt`). */
  readonly receivedAt: number;
};

export type OverlayLog = (level: "info" | "warn", msg: string) => void;

export type UpgradeOverlay = {
  /** A purchase confirmed on screen: upgrade `id` reached `level` at `at`. */
  readonly record: (id: number, level: number, at: number) => void;
  /**
   * The Save's levels with the overlay laid over. Drops the entries the Save
   * shows, and the ones a late enough Save still disagrees with (one log line each).
   */
  readonly levels: (save: OverlaySave, log?: OverlayLog) => number[];
  /** Drops every purchase: the game may have lost it. */
  readonly clear: () => void;
  /** When the last purchase was confirmed, also one no longer laid over; 0 for
   *  none. */
  readonly lastAt: () => number;
  /** How many purchases are laid over the Save. */
  readonly size: () => number;
};

type Entry = { level: number; at: number };

export const createUpgradeOverlay = (
  intervalMs = CLOUD_WRITE_INTERVAL_MS
): UpgradeOverlay => {
  const entries = new Map<number, Entry>();
  let lastAt = 0;
  return {
    record: (id, level, at) => {
      const old = entries.get(id);
      entries.set(id, { level: Math.max(level, old?.level ?? 0), at });
      lastAt = Math.max(lastAt, at);
    },
    levels: (save, log) => {
      const levels = [...save.levels];
      for (const [id, entry] of entries) {
        const saved = save.levels[id] ?? 0;
        if (saved >= entry.level) {
          entries.delete(id);
          continue;
        }
        if (save.receivedAt > entry.at + intervalMs) {
          entries.delete(id);
          log?.(
            "warn",
            `Save wins — ${upgradeName(id)} Lv ${entry.level} was confirmed on screen, but a Save received ${Math.round((save.receivedAt - entry.at) / 60_000)} min later still shows Lv ${saved}`
          );
          continue;
        }
        levels[id] = entry.level;
      }
      return levels;
    },
    clear: () => entries.clear(),
    lastAt: () => lastAt,
    size: () => entries.size,
  };
};
