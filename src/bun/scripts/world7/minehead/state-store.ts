import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { errorMessage } from "@/shared/error-message";
import type { OnDay } from "@/shared/minehead/due";
import type {
  MineheadMeasured,
  MineheadState,
  MineheadTriesSeen,
  MineheadUnread,
  UnfinishedMineheadGame,
} from "@/types/scripts";
import { NOTHING_KEPT, type StateStore } from "./minehead-memory";

const numberOrNull = (value: unknown): number | null =>
  typeof value === "number" ? value : null;

const unfinishedIn = (kept: unknown): UnfinishedMineheadGame | null => {
  if (typeof kept !== "object" || kept === null) {
    return null;
  }
  const { hp, lives, turn, seenAt, byApp } = kept as Record<string, unknown>;
  return {
    hp: numberOrNull(hp),
    lives: numberOrNull(lives),
    turn: numberOrNull(turn),
    seenAt: numberOrNull(seenAt) ?? 0,
    byApp: byApp === true,
  };
};

const recordOrNull = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const numbersIn = (value: unknown): (number | null)[] | null =>
  Array.isArray(value) ? value.map(numberOrNull) : null;

const measuredIn = (kept: unknown): MineheadMeasured | null => {
  const measured = recordOrNull(kept);
  const account = recordOrNull(measured?.account);
  const [seenAt, character, baseDamage] = [
    measured?.seenAt,
    measured?.character,
    measured?.baseDamage,
  ].map(numberOrNull);
  const upgradeLevels = numbersIn(account?.upgradeLevels);
  if (
    seenAt == null ||
    character == null ||
    baseDamage == null ||
    upgradeLevels === null
  ) {
    return null;
  }
  return {
    seenAt,
    character,
    baseDamage,
    currencyPerHour: numberOrNull(measured?.currencyPerHour),
    serverHp: numberOrNull(measured?.serverHp),
    serverCost: numberOrNull(measured?.serverCost),
    account: {
      upgradeLevels,
      doubledUpgrades:
        numbersIn(account?.doubledUpgrades)?.filter((id) => id !== null) ??
        null,
      bestHit: numberOrNull(account?.bestHit),
      jellyBosses: numberOrNull(account?.jellyBosses),
      summereadingLevel: numberOrNull(account?.summereadingLevel),
    },
  };
};

const triesIn = (kept: unknown): MineheadTriesSeen | null => {
  const tries = recordOrNull(kept);
  const left = numberOrNull(tries?.left);
  const seenAt = numberOrNull(tries?.seenAt);
  return left === null || seenAt === null
    ? null
    : { left, seenAt, saveClock: numberOrNull(tries?.saveClock) };
};

const boughtOnIn = (kept: unknown): OnDay | null => {
  const boughtOn = recordOrNull(kept);
  const at = numberOrNull(boughtOn?.at);
  return at === null ? null : { at, reset: numberOrNull(boughtOn?.reset) };
};

const unreadIn = (kept: unknown): MineheadUnread | null => {
  const unread = recordOrNull(kept);
  const runs = recordOrNull(unread?.runs);
  const at = numberOrNull(unread?.at);
  return runs === null || at === null
    ? null
    : {
        runs: Object.fromEntries(
          Object.entries(runs).map(([name, n]) => [name, numberOrNull(n) ?? 0])
        ),
        at,
        reset: numberOrNull(unread?.reset),
      };
};

/** @param file - Without one nothing is kept yet. One that does not read
 *   counts as "buys nothing", since a buy cannot be undone. */
export const createStateStore = (
  file: () => string,
  warn: (msg: string) => void
): StateStore => ({
  read: (): MineheadState => {
    try {
      const kept = JSON.parse(readFileSync(file(), "utf8")) as Partial<
        Record<keyof MineheadState, unknown>
      >;
      return {
        unfinished: unfinishedIn(kept.unfinished),
        buyingStoppedAt: numberOrNull(kept.buyingStoppedAt),
        measured: measuredIn(kept.measured),
        triesSeen: triesIn(kept.triesSeen),
        unread: unreadIn(kept.unread),
        boughtOn: boughtOnIn(kept.boughtOn),
      };
    } catch (error) {
      const isMissing = (error as NodeJS.ErrnoException).code === "ENOENT";
      if (!isMissing) {
        warn(`what was kept of Minehead does not read: ${errorMessage(error)}`);
      }
      return { ...NOTHING_KEPT, buyingStoppedAt: isMissing ? null : 0 };
    }
  },
  write: (state) => {
    try {
      mkdirSync(dirname(file()), { recursive: true });
      writeFileSync(file(), JSON.stringify(state));
    } catch (error) {
      warn(`the state of Minehead was not kept: ${errorMessage(error)}`);
    }
  },
});
