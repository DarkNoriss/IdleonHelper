// The owner mark of a data folder (#673, ADR 0091): of all apps that run on one
// folder, only the owner brings the Autos back and keeps which are on.
//
// The mark is a lock that the operating system holds for the process, taken by
// SQLite on a file with nothing in it. It is given to one process only, and it
// goes when that process ends, however it ends: no old mark can stay behind.
// The file itself says nothing and stays.

import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { errorMessage } from "../../shared/error-message";

export const OWNER_MARK_FILE = "queue-owner.lock";

export type OwnerMark =
  | {
      isOwner: true;
      /** Gives it up; the app itself keeps it until its process ends. */
      release: () => void;
    }
  /** A live process has it. */
  | { isOwner: false; because: "other-app" }
  | { isOwner: false; because: "no-mark"; error: string };

/** The locks this process has. A lock nobody refers to any more is closed by the
 *  garbage collector, and the mark would be free while the app still runs. */
const held = new Set<Database>();

/** Takes the mark of a data folder, without waiting for it. */
export const takeOwnerMark = (dir: string): OwnerMark => {
  let lock: Database | null = null;
  try {
    mkdirSync(dir, { recursive: true });
    const taken = new Database(join(dir, OWNER_MARK_FILE), { create: true });
    lock = taken;
    taken.run("PRAGMA busy_timeout = 0");
    // Never committed, and nothing is ever written in it. Not EXCLUSIVE: that
    // takes its last lock only while nobody else tries, so of two starts at
    // once both could be refused.
    taken.run("BEGIN IMMEDIATE");
    held.add(taken);
    return {
      isOwner: true,
      release: () => {
        held.delete(taken);
        taken.close();
      },
    };
  } catch (error) {
    lock?.close();
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" && code.startsWith("SQLITE_BUSY")
      ? { isOwner: false, because: "other-app" }
      : { isOwner: false, because: "no-mark", error: errorMessage(error) };
  }
};
