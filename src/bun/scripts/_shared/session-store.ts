// Auto sessions (#250, ADR 0012), common to every Script with an Auto (#416):
// one Auto session per Auto Queue item, kept as `<dir>/<queue item id>.jsonl`
// with one summary per line. The last `keep` sessions (by their last Cycle)
// stay; each new summary is told to `onAdded` (the view's push) as it lands.
// Each Script has a `dir` of its own.

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import type {
  SessionInfo,
  SessionSummary,
  SummaryAdded,
} from "@/shared/sessions";

/** Auto sessions kept on disk; older ones are deleted. */
export const KEPT_SESSIONS = 20;

const EXT = ".jsonl";
/** A Queue item id is a UUID: a plain file name, never a path. */
const SESSION_ID = /^[\w-]+$/;

export type SessionStore<Summary extends SessionSummary> = ReturnType<
  typeof createSessionStore<Summary>
>;

export const createSessionStore = <Summary extends SessionSummary>(options: {
  dir: string;
  keep?: number;
  onAdded?: (added: SummaryAdded<Summary>) => void;
}) => {
  const { dir } = options;
  const keep = options.keep ?? KEPT_SESSIONS;
  const fileOf = (id: string): string => join(dir, `${id}${EXT}`);

  /** A session's summaries; a line that does not parse is skipped. */
  const read = (id: string): Summary[] => {
    if (!SESSION_ID.test(id) || !existsSync(fileOf(id))) {
      return [];
    }
    return readFileSync(fileOf(id), "utf8")
      .split("\n")
      .flatMap((line) => {
        if (line.trim() === "") {
          return [];
        }
        try {
          return [JSON.parse(line) as Summary];
        } catch {
          return [];
        }
      });
  };

  /** The sessions on disk, newest (by last Cycle) first. */
  const list = (): SessionInfo[] => {
    if (!existsSync(dir)) {
      return [];
    }
    return readdirSync(dir)
      .filter((f) => f.endsWith(EXT))
      .flatMap((f): SessionInfo[] => {
        const id = f.slice(0, -EXT.length);
        const cycles = read(id);
        return cycles.length === 0
          ? []
          : [
              {
                id,
                start: cycles[0]!.start,
                end: cycles.at(-1)!.end,
                cycles: cycles.length,
              },
            ];
      })
      .sort((a, b) => b.end - a.end);
  };

  /**
   * Every summary of the sessions whose last Cycle ended at `since` or
   * later, older Cycles of those sessions included (the Knowledge rate, #253,
   * needs to see how far back they reach).
   */
  const recent = (since: number): Summary[] =>
    list()
      .filter((s) => s.end >= since)
      .flatMap((s) => read(s.id));

  const prune = (): void => {
    for (const old of list().slice(keep)) {
      rmSync(fileOf(old.id), { force: true });
    }
  };

  /** Appends one summary to its session, then drops the oldest past `keep`. */
  const append = (sessionId: string, summary: Summary): void => {
    if (!SESSION_ID.test(sessionId)) {
      throw new Error(`sessions: not a session id: ${sessionId}`);
    }
    mkdirSync(dir, { recursive: true });
    appendFileSync(fileOf(sessionId), `${JSON.stringify(summary)}\n`);
    prune();
    options.onAdded?.({ sessionId, summary });
  };

  return { append, list, read, recent } as const;
};
