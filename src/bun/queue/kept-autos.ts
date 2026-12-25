// Which Autos are on, with their ids and settings, and whether the Queue is
// paused, kept on disk so that an app start brings them back (#673, ADR 0091).
// Only the owner of the data folder reads and writes it.

import { readFileSync, renameSync } from "node:fs";
import { errorMessage } from "../../shared/error-message";
import type { QueueNote } from "../../shared/queue-note";
import type { QueueSnapshot } from "../../types/scripts";
import { SESSION_ID } from "../scripts/_shared/session-store";
import { replaceFile } from "../utils/replace-file";
import type { QueueEngine } from "./engine";
import type { OwnerMark } from "./owner-mark";

export const KEPT_AUTOS_FILE = "queue-autos.json";
const VERSION = 1;
const WRITE_AGAIN_MS = 5000;

/** One Auto. The last one of a Script stays when it is taken out, as off. */
export type KeptAuto = {
  scriptId: string;
  /** The Queue item's id, which its session on disk is named by. */
  itemId: string;
  args: unknown[];
  isOn: boolean;
};

type KeptQueue = {
  version: typeof VERSION;
  isPaused: boolean;
  autos: KeptAuto[];
};

const NOTHING: KeptQueue = { version: VERSION, isPaused: false, autos: [] };

const isKeptAuto = (value: unknown): value is KeptAuto => {
  const auto = value as Partial<KeptAuto> | null;
  return (
    typeof auto === "object" &&
    auto !== null &&
    typeof auto.scriptId === "string" &&
    typeof auto.itemId === "string" &&
    SESSION_ID.test(auto.itemId) &&
    Array.isArray(auto.args) &&
    typeof auto.isOn === "boolean"
  );
};

/** What is on disk, or nothing when there is no file; throws when it does not
 *  read as a whole: a part of it could miss what the player turned off. */
const read = (file: string): KeptQueue => {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return NOTHING;
    }
    throw error;
  }
  const kept = JSON.parse(text) as Partial<KeptQueue> | null;
  if (
    kept?.version !== VERSION ||
    typeof kept.isPaused !== "boolean" ||
    !Array.isArray(kept.autos) ||
    !kept.autos.every(isKeptAuto)
  ) {
    throw new Error("it is not in the form the app writes");
  }
  return { version: VERSION, isPaused: kept.isPaused, autos: kept.autos };
};

export type KeptAutosDeps = {
  file: string;
  mark: OwnerMark;
  /** Shows the player what is wrong with it; null when nothing is. */
  publishNote: (note: QueueNote | null) => void;
  log: (level: "log" | "warn" | "error", message: string) => void;
  /** Whether an Auto is in the Queue for one Daily step alone (#675):
   *  the player did not start it, so what is kept of the Script stays. */
  isBorrowed?: (itemId: string) => boolean;
  /** How long after a failed write the next try is. */
  writeAgainMs?: number;
};

export const createKeptAutos = ({
  file,
  mark,
  publishNote,
  log,
  isBorrowed = () => false,
  writeAgainMs = WRITE_AGAIN_MS,
}: KeptAutosDeps) => {
  let kept = NOTHING;
  /** What the file says; null when that is not known. */
  let written: string | null = null;
  /** Between `bringBack` and `stop`, and only for the owner. */
  let isKeeping = false;
  let isAuto: QueueEngine["isAuto"] = () => false;
  let latest: QueueSnapshot | null = null;
  /** Autos that are not in the Queue though nobody turned them off. */
  const absent = new Set<string>();
  let again: ReturnType<typeof setTimeout> | null = null;
  let note: QueueNote | null = null;
  let isUnreadable = false;
  let isBackendGone = false;
  let isWritten = true;

  const showNote = (): void => {
    let next: QueueNote | null = null;
    if (!mark.isOwner) {
      next = mark.because;
    } else if (!isWritten) {
      next = "not-kept";
    } else if (isBackendGone) {
      next = "backend-gone";
    } else if (isUnreadable) {
      next = "unreadable";
    }
    if (note !== next) {
      note = next;
      publishNote(next);
    }
  };

  const store = (): void => {
    const text = JSON.stringify(kept);
    if (text === written) {
      return;
    }
    if (again !== null) {
      clearTimeout(again);
      again = null;
    }
    try {
      replaceFile(file, text);
      written = text;
      isWritten = true;
    } catch (error) {
      written = null;
      log(
        "error",
        `which Autos are on could not be written; tried again in ${writeAgainMs / 1000} s - ${errorMessage(error)}`
      );
      isWritten = false;
      again = setTimeout(() => {
        again = null;
        if (isKeeping) {
          store();
        }
      }, writeAgainMs);
    }
    showNote();
  };

  /** The Autos of the Queue, and of each other Script the last one it had. */
  const autosNow = (queue: QueueSnapshot["queue"]): KeptAuto[] => {
    const on = queue
      .filter((item) => isAuto(item) && !isBorrowed(item.itemId))
      .map(({ scriptId, itemId, args }): KeptAuto => ({
        scriptId,
        itemId,
        args,
        isOn: true,
      }));
    const gone = new Map<string, KeptAuto>();
    for (const auto of kept.autos) {
      if (!on.some(({ scriptId }) => scriptId === auto.scriptId)) {
        gone.set(auto.scriptId, {
          ...auto,
          isOn: auto.isOn && absent.has(auto.itemId),
        });
      }
    }
    return [...on, ...gone.values()];
  };

  /** Keeps what the Queue is now; every change of it comes here. */
  const keep = (snapshot: QueueSnapshot): void => {
    if (!isKeeping) {
      return;
    }
    latest = snapshot;
    kept = {
      version: VERSION,
      isPaused: snapshot.engineState === "paused",
      autos: autosNow(snapshot.queue),
    };
    store();
  };

  /** The backend is gone and an Auto is about to leave the Queue with it, though
   *  nobody turned it off: it counts as on until the player empties the Queue,
   *  presses "clear all" or starts it again. */
  const lose = (itemId: string): void => {
    if (kept.autos.some((auto) => auto.itemId === itemId && auto.isOn)) {
      absent.add(itemId);
      isBackendGone = true;
      showNote();
    }
  };

  /** The player took an Auto of the Script out: that turns it off, also one
   *  that is not in the Queue since the backend went. */
  const turnedOff = (scriptId: string): void => {
    for (const auto of kept.autos) {
      if (auto.scriptId === scriptId) {
        absent.delete(auto.itemId);
      }
    }
    if (absent.size === 0) {
      isBackendGone = false;
      showNote();
    }
  };

  /** The player emptied the Queue: nothing that is not in it is on. */
  const forgetLost = (): void => {
    absent.clear();
    isBackendGone = false;
    showNote();
    if (latest !== null) {
      keep(latest);
    }
  };

  /**
   * At an app start, once the Scripts are registered: puts the Autos that were
   * on back into the Queue, and pauses it if it was. From then on `keep` keeps
   * what changes.
   */
  const bringBack = (
    engine: Pick<QueueEngine, "restore" | "isAuto" | "get">
  ): void => {
    if (!mark.isOwner) {
      showNote();
      log(
        "warn",
        mark.because === "other-app"
          ? "another app that runs uses the same data folder: no Auto is brought back here, and this app keeps nothing of its Queue"
          : `it could not be told whether another app uses the data folder: no Auto is brought back, and nothing of the Queue is kept - ${mark.error}`
      );
      return;
    }
    isAuto = engine.isAuto;
    try {
      kept = read(file);
      written = JSON.stringify(kept);
    } catch (error) {
      log(
        "error",
        `which Autos were on does not read, so none is brought back (${file}) - ${errorMessage(error)}`
      );
      isUnreadable = true;
      showNote();
      try {
        // It must not read at a later start: the player may stop all until then.
        renameSync(file, `${file}.unreadable`);
        written = JSON.stringify(NOTHING);
      } catch (renameError) {
        log("warn", `it stays in its place - ${errorMessage(renameError)}`);
      }
    }
    // Another build may know the ones that this one does not.
    const unknown = engine.restore(
      kept.autos.filter((auto) => auto.isOn),
      { isPaused: kept.isPaused }
    );
    for (const itemId of unknown) {
      absent.add(itemId);
    }
    isKeeping = true;
    keep(engine.get());
  };

  return {
    /** The last args a Script's Auto had, on or off; null when it had none. */
    argsOf: (scriptId: string): readonly unknown[] | null =>
      kept.autos.find((auto) => auto.scriptId === scriptId)?.args ?? null,
    bringBack,
    keep,
    /** Whose an Auto is changed, and the Queue did not. */
    keepAgain: (): void => {
      if (latest !== null) {
        keep(latest);
      }
    },
    lose,
    turnedOff,
    forgetLost,
    /** The app quits: what falls out of the Queue from now on turns nothing
     *  off. */
    stop: (): void => {
      if (isKeeping && again !== null) {
        store();
      }
      isKeeping = false;
      if (again !== null) {
        clearTimeout(again);
        again = null;
      }
    },
  } as const;
};
