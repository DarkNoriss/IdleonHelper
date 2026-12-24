// What the app takes from the game's Local save (#459): the Heartbeat, the
// game's own clock, who is in play and the list of names. Nothing else of it
// is read, and it is only ever read. Which key each value comes from is in
// `docs/game-data/research.md`.
//
// A read takes about 77 ms, so it runs in a worker: ask through
// `local-save-thread.ts`, never `createLocalSaveReader` on the Bun main thread.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { unserializeHaxe } from "./haxe";
import { type LevelDbEntry, logEntries, tableEntries } from "./leveldb";

export type LocalSave = {
  /** The Heartbeat: the PC's clock as the game last wrote it, epoch ms. */
  readonly heartbeat: number;
  /** `CloudsaveTimer`: the game's own clock, in seconds of play; null when the
   *  save has none, because nothing depends on it yet. */
  readonly cloudsaveTimer: number | null;
  /** The name of the character in play; null when nobody was picked. */
  readonly character: string | null;
  /** The account's names, in the order of the main menu. */
  readonly names: readonly string[];
  /** The size of the save as stored; see `longestWriteGapMs`. */
  readonly bytes: number;
};

export type LocalSaveProblem =
  /** The game's folder is not there. */
  | "no-folder"
  /** The folder holds no save. */
  | "no-save"
  /** The files or the save in them do not make sense. */
  | "damaged"
  /** A file could not be opened or read. */
  | "unreadable"
  /** The worker did not start or broke off: nothing was read. */
  | "no-worker";

export type LocalSaveReading =
  | { readonly ok: true; readonly save: LocalSave }
  | {
      readonly ok: false;
      readonly problem: LocalSaveProblem;
      /** For the log: never a name, a value or a path. */
      readonly detail: string;
    };

/** Chromium writes at most this much of one page's storage an hour (100 MiB, measured in #452). */
const BYTES_PER_HOUR = 100 * 1024 * 1024;
/** The least gap taken. A guess to be safe: no small save was ever measured. */
const LEAST_WRITE_GAP_MS = 60_000;

/**
 * The longest gap between two writes of the Local save to the disk, by its
 * size: 177 s for 5.15 MB, and it grows with the save.
 */
export const longestWriteGapMs = (bytes: number): number =>
  Math.max(LEAST_WRITE_GAP_MS, (bytes / BYTES_PER_HOUR) * 3_600_000);

/** The place of the character in play in the list of names, from 0; null when it is not known. */
export const characterPlace = (
  save: Pick<LocalSave, "character" | "names">
): number | null => {
  const place = save.character ? save.names.indexOf(save.character) : -1;
  return place < 0 ? null : place;
};

/** Where the game keeps it: its page's localStorage, in its own profile. */
export const localSaveDir = (): string =>
  join(
    process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"),
    "legends-of-idleon",
    "Local Storage",
    "leveldb"
  );

/** The save's text to the values; throws when one that must be there is not. */
export const parseLocalSave = (text: string): Omit<LocalSave, "bytes"> => {
  const root = unserializeHaxe(text);
  if (root === null || typeof root !== "object") {
    throw new Error("the save is no object");
  }
  const fields = root as Record<string, unknown>;
  const number = (key: string): number | null => {
    const value = fields[key];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  const heartbeat = number("MinimizeTime");
  if (heartbeat === null) {
    throw new Error("MinimizeTime is no number");
  }
  const list = (key: string): readonly unknown[] => {
    const value = fields[key];
    return Array.isArray(value) ? value : [];
  };
  const character = list("UserInfo")[0];
  return {
    heartbeat: heartbeat * 1000,
    cloudsaveTimer: number("CloudsaveTimer"),
    character:
      typeof character === "string" && character !== "" ? character : null,
    // A name's place is its index, so an entry that is no name keeps its place.
    names: list("GetPlayersUsernames").map((name) =>
      typeof name === "string" ? name : ""
    ),
  };
};

/** The file functions the reader uses; a test hands in its own. */
export type LocalSaveFiles = {
  readonly list: (dir: string) => readonly string[];
  readonly stat: (path: string) => {
    readonly size: number;
    readonly mtimeMs: number;
  };
  readonly read: (path: string) => Buffer;
};

const diskFiles: LocalSaveFiles = {
  list: (dir) => readdirSync(dir),
  stat: (path) => statSync(path),
  read: (path) => readFileSync(path),
};

/** The files with entries in them. `LOCK` is the running game's and is never opened. */
const DATA_FILE = /^\d+\.(?:log|ldb|sst)$/;

/** The game's page stores it under its own address, a colon and this name. */
const SAVE_KEY = Buffer.from(":mySave", "latin1");

const errorCode = (error: unknown): string =>
  (error as { code?: string } | null)?.code ?? "unknown";

const failed = (
  problem: LocalSaveProblem,
  detail: string
): LocalSaveReading => ({ ok: false, problem, detail });

/** Chromium's string: a first byte of 1 for Latin-1, of 0 for UTF-16. */
const storedText = (value: Buffer): string =>
  value.toString(value[0] === 1 ? "latin1" : "utf16le", 1);

const readingOf = (
  files: readonly { name: string; bytes: Buffer }[]
): LocalSaveReading => {
  try {
    let newest: LevelDbEntry | null = null;
    for (const { name, bytes } of files) {
      const entries = name.endsWith(".log")
        ? logEntries(bytes)
        : tableEntries(bytes);
      for (const entry of entries) {
        if (
          entry.key.subarray(-SAVE_KEY.length).equals(SAVE_KEY) &&
          (newest === null || entry.sequence > newest.sequence)
        ) {
          newest = entry;
        }
      }
    }
    const value = newest?.value ?? null;
    if (value === null) {
      return failed("no-save", "no file holds a save");
    }
    return {
      ok: true,
      save: { ...parseLocalSave(storedText(value)), bytes: value.length },
    };
  } catch (error) {
    // The messages of this folder's own errors name no value.
    return failed(
      "damaged",
      error instanceof Error ? error.message : "unknown"
    );
  }
};

/**
 * A reader of the Local save in `dir`. It reads the files again only when one
 * of them changed; until then it gives its last answer. The game may delete a
 * file while it is being read, or be in the middle of writing one, so a read
 * that fails is tried once more from the start.
 */
export const createLocalSaveReader = (
  files: LocalSaveFiles = diskFiles
): ((dir: string) => LocalSaveReading) => {
  let last: {
    readonly seen: string;
    readonly reading: LocalSaveReading;
  } | null = null;

  const readOnce = (dir: string): LocalSaveReading => {
    let names: string[];
    try {
      names = files.list(dir).filter((name) => DATA_FILE.test(name));
    } catch (error) {
      const code = errorCode(error);
      return code === "ENOENT" || code === "ENOTDIR"
        ? failed("no-folder", "the game's folder is not there")
        : failed("unreadable", `the folder cannot be listed (${code})`);
    }
    try {
      // Looked at before the reading: a write in between shows as a change
      // the next time.
      const seen = JSON.stringify([
        dir,
        ...names.sort().map((name) => {
          const { size, mtimeMs } = files.stat(join(dir, name));
          return [name, size, mtimeMs];
        }),
      ]);
      if (last?.seen === seen) {
        return last.reading;
      }
      const reading = readingOf(
        names.map((name) => ({ name, bytes: files.read(join(dir, name)) }))
      );
      last = { seen, reading };
      return reading;
    } catch (error) {
      return failed(
        "unreadable",
        `a file cannot be read (${errorCode(error)})`
      );
    }
  };

  return (dir) => {
    const reading = readOnce(dir);
    const again =
      !reading.ok &&
      (reading.problem === "unreadable" || reading.problem === "damaged");
    return again ? readOnce(dir) : reading;
  };
};
