// The first 30-day forecast of each Research session (#421), kept as
// `<dir>/<queue item id>.json`: what Research Auto earned is compared with it
// later (#422). It is written once; a later forecast of the session starts
// from a layout Research Auto already changed.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { KeptForecast } from "@/shared/research/forecast";
import { KEPT_SESSIONS, SESSION_ID } from "../../_shared/session-store";

const EXT = ".json";

export type FirstForecasts = ReturnType<typeof createFirstForecasts>;

export const createFirstForecasts = ({
  dir,
  keep: sessions = KEPT_SESSIONS,
}: {
  dir: string;
  keep?: number;
}) => {
  const fileOf = (sessionId: string): string => join(dir, `${sessionId}${EXT}`);

  const prune = (justKept: string): void => {
    const older = readdirSync(dir)
      .filter((file) => file.endsWith(EXT) && file !== `${justKept}${EXT}`)
      .map((file) => join(dir, file))
      .map((path) => ({ path, at: statSync(path).mtimeMs }))
      .sort((a, b) => b.at - a.at);
    for (const { path } of older.slice(sessions - 1)) {
      rmSync(path, { force: true });
    }
  };

  return {
    /** Keeps a session's first forecast; false when it has one. */
    keep: (sessionId: string, forecast: KeptForecast): boolean => {
      if (!SESSION_ID.test(sessionId)) {
        throw new Error(`forecasts: not a session id: ${sessionId}`);
      }
      if (existsSync(fileOf(sessionId))) {
        return false;
      }
      mkdirSync(dir, { recursive: true });
      // Renamed into place, so that a half written one is never the first.
      const half = `${fileOf(sessionId)}.tmp`;
      writeFileSync(half, JSON.stringify(forecast));
      renameSync(half, fileOf(sessionId));
      prune(sessionId);
      return true;
    },

    /** A session's first forecast; null when none was kept. */
    read: (sessionId: string): KeptForecast | null =>
      SESSION_ID.test(sessionId) && existsSync(fileOf(sessionId))
        ? (JSON.parse(readFileSync(fileOf(sessionId), "utf8")) as KeptForecast)
        : null,
  } as const;
};
