// What Alchemy Auto did of the Game day, on disk beside the coins of the day
// (#709): after a start of the app it knows whether the day's Cycle was played.
// A few hundred bytes, written once at the end of a Run that changed it.

import { readFileSync } from "node:fs";
import {
  ALCHEMY_PARTS,
  type AlchemyDay,
  type AlchemyPart,
} from "../../../../shared/alchemy/due";
import { replaceFile } from "../../../utils/replace-file";

export type LastCycleStore = {
  /** null when none was kept. Throws when it cannot be read. */
  read: () => AlchemyDay | null;
  /** Throws when it cannot be written. */
  write: (day: AlchemyDay) => void;
};

const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const isPart = (value: unknown): value is AlchemyPart =>
  (ALCHEMY_PARTS as readonly unknown[]).includes(value);

const dayIn = (kept: unknown): AlchemyDay | null => {
  if (typeof kept !== "object" || kept === null) {
    return null;
  }
  const { reset, fullAt, ended } = kept as Record<string, unknown>;
  return isTime(reset) &&
    (fullAt === null || isTime(fullAt)) &&
    Array.isArray(ended)
    ? { reset, fullAt, ended: ended.filter(isPart) }
    : null;
};

export const createLastCycleStore = (file: () => string): LastCycleStore => ({
  read: () => {
    let text: string;
    try {
      text = readFileSync(file(), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
    const day = dayIn(JSON.parse(text));
    if (day === null) {
      throw new Error("it holds something else");
    }
    return day;
  },
  write: (day) => replaceFile(file(), JSON.stringify(day)),
});
