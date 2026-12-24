// The Mine Currency per hour, from the Saves the page gets while the app runs:
// the Save does not hold it. It is the rate while the game runs.
import {
  mineCurrencyPerHourWith,
  type MineheadAccount,
} from "@/shared/minehead/rules";

/** What a Save says about it. */
export type SavedCurrency = {
  /** The game's clock when it wrote the Save, seconds. */
  clock: number | null;
  mineCurrency: number | null;
  opponentsBeaten: number | null;
  account: MineheadAccount;
};

export type CurrencyWatch = {
  /** The first Save the newest one is measured against. */
  anchor: SavedCurrency | null;
  newest: SavedCurrency | null;
  /** With the upgrades it was measured with. */
  measured: { perHour: number; account: MineheadAccount } | null;
};

export const NO_CURRENCY_RATE: CurrencyWatch = {
  anchor: null,
  newest: null,
  measured: null,
};

/** Seconds between two Saves of a game that stayed open. It writes one every
 *  few minutes, and a closed game pays nothing while its clock goes on. */
const LONGEST_GAP = 15 * 60;

const sameUpgrades = (a: MineheadAccount, b: MineheadAccount): boolean =>
  a.upgradeLevels.every((level, i) => level === b.upgradeLevels[i]) &&
  String(a.doubledUpgrades) === String(b.doubledUpgrades);

const lostLevels = (before: MineheadAccount, after: MineheadAccount) =>
  before.upgradeLevels.some(
    (level, i) => (after.upgradeLevels[i] ?? 0) < (level ?? 0)
  );

/** What is known of the rate once `saved` has come. */
export const watchCurrency = (
  watch: CurrencyWatch,
  saved: SavedCurrency
): CurrencyWatch => {
  const { anchor, newest, measured } = watch;
  const anew = { anchor: saved, newest: saved, measured: null };
  if (saved.clock === null || saved.mineCurrency === null) {
    return NO_CURRENCY_RATE;
  }
  if (anchor === null || newest === null) {
    return anew;
  }
  const gap = saved.clock - newest.clock!;
  if (gap === 0) {
    return watch;
  }
  // An older Save or a lost level: another account, perhaps. A win can raise
  // the rate.
  if (
    gap < 0 ||
    saved.opponentsBeaten !== newest.opponentsBeaten ||
    lostLevels(newest.account, saved.account)
  ) {
    return anew;
  }
  if (
    gap > LONGEST_GAP ||
    !sameUpgrades(newest.account, saved.account) ||
    saved.mineCurrency <= newest.mineCurrency!
  ) {
    return { ...anew, measured };
  }
  return {
    anchor,
    newest: saved,
    measured: {
      perHour:
        ((saved.mineCurrency - anchor.mineCurrency!) * 3600) /
        (saved.clock - anchor.clock!),
      account: saved.account,
    },
  };
};

/** The rate with the upgrades of today; null while it is not known. */
export const perHourNow = (
  { measured }: CurrencyWatch,
  now: MineheadAccount
): number | null =>
  measured && mineCurrencyPerHourWith(measured.perHour, measured.account, now);
