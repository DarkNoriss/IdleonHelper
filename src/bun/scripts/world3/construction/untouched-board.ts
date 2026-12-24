// The Untouched board (#519): the Cog board as it lay before the app's first
// drag ever, kept as one file. It is written once and never again, as every
// later board is one the app had a hand in.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { KeptBoard } from "../../../../shared/construction/kept-board";

export const createUntouchedBoard = (dir: string) => {
  const file = join(dir, "untouched-board.json");
  return {
    /** Writes it down, unless one is there. */
    keep: (board: () => KeptBoard): void => {
      if (existsSync(file)) {
        return;
      }
      mkdirSync(dir, { recursive: true });
      // Renamed into place, so that a half written one is never kept.
      writeFileSync(`${file}.tmp`, JSON.stringify(board()));
      renameSync(`${file}.tmp`, file);
    },
    /** Null when the app never moved a Cog. */
    read: (): KeptBoard | null =>
      existsSync(file)
        ? (JSON.parse(readFileSync(file, "utf8")) as KeptBoard)
        : null,
  } as const;
};
