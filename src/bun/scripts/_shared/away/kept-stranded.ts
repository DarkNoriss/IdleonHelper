// The character that an Auto left off its map, kept on disk too, so that the
// Auto brings it home after the app died in the middle of a trip (#723, ADR
// 0110).

import { readFileSync, rmSync } from "node:fs";
import { errorMessage } from "../../../../shared/error-message";
import { replaceFile } from "../../../utils/replace-file";
import { type AwayLog, mapName } from "./away";
import type { Stranded } from "./go-away";

/** In the data folder of each Auto. */
export const LEFT_CHARACTER_FILE = "left-character.json";
/** How long after its last write a record is followed, by the PC's clock. */
export const HONOURED_MS = 24 * 60 * 60_000;
const VERSION = 1;
/** Of a file that does not read, for the log. */
const MOST_SHOWN = 400;

type Kept = {
  version: typeof VERSION;
  stranded: Stranded;
  /** The Queue item whose Run left it. */
  itemId: string;
  writtenAt: number;
};

export type KeptStrandedDeps = {
  /** Without one it is kept only while the app runs. */
  file?: () => string;
  log?: AwayLog;
  now?: () => number;
  /** Has the text on disk when it returns. */
  write?: (file: string, text: string) => void;
};

const parse = (text: string): Kept => {
  const kept = JSON.parse(text) as Partial<Kept> | null;
  const stranded = kept?.stranded as Partial<Stranded> | undefined;
  if (
    kept?.version !== VERSION ||
    typeof kept.itemId !== "string" ||
    !Number.isFinite(kept.writtenAt) ||
    !Number.isInteger(stranded?.character) ||
    !Number.isInteger(stranded?.home) ||
    !Array.isArray(stranded?.on) ||
    stranded.on.length === 0 ||
    !stranded.on.every(Number.isInteger) ||
    (stranded.auto !== "on" && stranded.auto !== "off")
  ) {
    throw new Error("it is not in the form the app writes");
  }
  return kept as Kept;
};

/** Reads what an earlier start of the app kept, once, as it is made. */
export const createKeptStranded = ({
  file,
  log = () => {},
  now = Date.now,
  write = replaceFile,
}: KeptStrandedDeps = {}) => {
  let kept: Kept | null = null;

  const removeFile = (): void => {
    if (file === undefined) {
      return;
    }
    try {
      rmSync(file(), { force: true });
    } catch (error) {
      log(
        "warn",
        `the way home on disk could not be removed: ${errorMessage(error)}`
      );
    }
  };

  const load = (): void => {
    if (file === undefined) {
      return;
    }
    let text = "";
    try {
      text = readFileSync(file(), "utf8");
      kept = parse(text);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return;
      }
      log(
        "warn",
        `the way home kept on disk does not read, so no character is brought back by it: look yourself whether one stands off its map with AUTO off. ${errorMessage(error)}${text === "" ? "" : `. It says: ${text.slice(0, MOST_SHOWN)}`}`
      );
      removeFile();
    }
  };

  /** Drops a record that is too old to follow. One from the future
   *  says as little: the PC's clock was moved. */
  const dropOld = (): void => {
    if (kept === null || Math.abs(now() - kept.writtenAt) < HONOURED_MS) {
      return;
    }
    const { on, home, auto } = kept.stranded;
    log(
      "warn",
      `the character was left on ${on.map(mapName).join(" or ")} at ${new Date(kept.writtenAt).toISOString()}, not within the last ${HONOURED_MS / 3_600_000} hours, so it is not brought back any more: its own map was ${mapName(home)}, and AUTO was ${auto}. Put it right by hand if it still stands there`
    );
    kept = null;
    removeFile();
  };

  const writeFile = (): void => {
    if (file === undefined) {
      return;
    }
    try {
      write(file(), JSON.stringify(kept));
    } catch (error) {
      log(
        "error",
        `the way home could not be written to disk, so it is lost if the app ends now: ${errorMessage(error)}`
      );
    }
  };

  load();
  dropOld();

  return {
    /** null when there is none, or none young enough. */
    get: (): Stranded | null => {
      dropOld();
      return kept?.stranded ?? null;
    },
    /** The Queue item whose Run left the character; null without a record. */
    itemId: (): string | null => kept?.itemId ?? null,
    /** Epoch ms; null without a record. */
    writtenAt: (): number | null => kept?.writtenAt ?? null,
    /** On disk when this returns: the input that follows may be the last thing
     *  the app does. Null: the character is as it was. */
    set: (stranded: Stranded | null, itemId: string): void => {
      if (stranded === null) {
        kept = null;
        removeFile();
        return;
      }
      kept = { version: VERSION, stranded, itemId, writtenAt: now() };
      writeFile();
    },
    /** Marks the record, if any, until a trip writes it anew. Its time stays:
     *  the 24 hours do not start again. */
    gameRestarted: (): void => {
      dropOld();
      if (kept === null || kept.stranded.gameRestarted === true) {
        return;
      }
      kept = { ...kept, stranded: { ...kept.stranded, gameRestarted: true } };
      writeFile();
    },
    removeFile,
  } as const;
};

export type KeptStranded = ReturnType<typeof createKeptStranded>;
