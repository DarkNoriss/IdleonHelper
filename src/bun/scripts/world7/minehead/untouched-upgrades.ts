// The Untouched upgrades (#570): the Minehead upgrades as they were before the
// Script first bought one, kept as one file. It is written once and never
// again: every later state is one the Script had a hand in.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { MineheadSave } from "@/types/minehead";

export type UntouchedUpgrades = Pick<
  MineheadSave,
  "upgradeLevels" | "doubledUpgrades"
> & {
  /** When they were kept, epoch ms. */
  at: number;
};

export const createUntouchedUpgrades = (dir: () => string) => {
  const file = (): string => join(dir(), "untouched-upgrades.json");
  return {
    /** Writes them down, unless a file is there, whatever is in it. Throws when
     *  they cannot be kept: then nothing may be bought. */
    keep: (upgrades: UntouchedUpgrades): "kept" | "there" => {
      if (existsSync(file())) {
        return "there";
      }
      mkdirSync(dir(), { recursive: true });
      // Renamed into place, so that a half written one is never kept.
      writeFileSync(`${file()}.tmp`, JSON.stringify(upgrades));
      renameSync(`${file()}.tmp`, file());
      return "kept";
    },
    /** For a first buy that did not come about: the levels right before the
     *  real one are to be kept. */
    drop: (): void => rmSync(file(), { force: true }),
    /** null when the Script never bought anything. */
    read: (): UntouchedUpgrades | null =>
      existsSync(file())
        ? (JSON.parse(readFileSync(file(), "utf8")) as UntouchedUpgrades)
        : null,
  } as const;
};

export type UntouchedStore = ReturnType<typeof createUntouchedUpgrades>;
