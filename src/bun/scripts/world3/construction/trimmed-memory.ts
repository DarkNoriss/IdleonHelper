// How many Trimmed slots the account has (#522): only the screen shows them all,
// so the last count is kept as one file, over a start of the app.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { JELLYFISH_SLOT } from "../../../../shared/construction/buildings";

/** All 8 Build slots. */
const MOST = JELLYFISH_SLOT + 1;

export const createTrimmedMemory = (
  dir: () => string,
  publish: (count: number) => void = () => {}
) => {
  let count: number | null | undefined;
  const file = (): string => join(dir(), "trimmed-slots.json");
  const read = (): number | null => {
    if (!existsSync(file())) {
      return null;
    }
    try {
      const kept: unknown = JSON.parse(readFileSync(file(), "utf8"));
      return Number.isInteger(kept) &&
        (kept as number) >= 0 &&
        (kept as number) <= MOST
        ? (kept as number)
        : null;
    } catch {
      return null;
    }
  };
  return {
    /** Null when no Run has seen the Build slots yet. */
    count: (): number | null =>
      count === undefined ? (count = read()) : count,
    saw: (seen: number): void => {
      count = seen;
      publish(seen);
      mkdirSync(dir(), { recursive: true });
      // Renamed into place, so that a half written one is never kept.
      writeFileSync(`${file()}.tmp`, JSON.stringify(seen));
      renameSync(`${file()}.tmp`, file());
    },
  } as const;
};

export type TrimmedMemory = Pick<
  ReturnType<typeof createTrimmedMemory>,
  "count" | "saw"
>;
