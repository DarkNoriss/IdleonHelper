// Made-up days of Minehead Auto on the Sample Save's account, for the gain
// (#573): the currency is spent on the first day, and three games are lost each
// day.
import type { MineheadCycleSummary, MineheadThen } from "../cycle-summary";
import type { GainInput } from "../gain";
import { gameKit } from "../game";
import type { PlayedGame } from "../played-game";
import { type MineheadAccount, upgradeCost, withLevels } from "../rules";
import { playedCycle } from "./played-cycle";
import { SAMPLE, SAMPLE_BASE_DAMAGE, SAMPLE_BEATEN } from "./sample-account";

export const HOUR = 60 * 60_000;
export const DAY = 24 * HOUR;
/** Ten in the morning where the test runs. */
export const START = new Date(2026, 11, 1, 10).getTime();

/** Outside bonuses that the Sample Save's account does not have. */
const OUTSIDE = { ...SAMPLE.outside, square146: 5, square166: 1 };

/** The first 30 that `planBuys` names for the Sample Save. */
const GOOD_BUYS: readonly number[] = [
  2, 8, 9, 9, 3, 9, 4, 3, 4, 3, 9, 7, 4, 7, 3, 4, 7, 7, 9, 4, 3, 7, 4, 7, 4, 9,
  7, 4, 7, 2,
];

const [GAME] = playedCycle(0).games;

export const lostGame = (
  account: MineheadAccount,
  more: Partial<PlayedGame> = {}
): PlayedGame => ({
  ...GAME!,
  opponent: SAMPLE_BEATEN,
  kit: gameKit(account, OUTSIDE)!,
  hp: 100_000,
  chance: 0.02,
  expected: { mean: 0.6, spread: 0.25 },
  turns: [{ ...GAME!.turns[0]!, hp: 40_000 }],
  ...more,
});

export const madeDays = (
  days: number,
  buys: readonly number[] = GOOD_BUYS
): GainInput & { cycles: MineheadCycleSummary[] } => {
  const start = SAMPLE.account;
  let account: MineheadAccount = start;
  const bought: MineheadCycleSummary["bought"] = [];
  for (const upgrade of buys) {
    const cost = upgradeCost(upgrade, account, SAMPLE.discount)!;
    account = withLevels(account, upgrade, 1);
    bought.push({ upgrade, level: account.upgradeLevels[upgrade]!, cost });
  }
  const then = (
    { upgradeLevels }: MineheadAccount,
    triesLeft: number
  ): MineheadThen => ({
    opponent: SAMPLE_BEATEN,
    triesLeft,
    mineCurrency: 0,
    currencyPerHour: null,
    baseDamage: SAMPLE_BASE_DAMAGE,
    strength: null,
    levels: upgradeLevels,
    researchLevel: SAMPLE.researchLevel,
  });
  return {
    cycles: Array.from({ length: days }, (_, day) => {
      const at = START + day * DAY;
      return playedCycle(at, {
        end: at + 5 * 60_000,
        before: then(day === 0 ? start : account, 3),
        after: then(account, 0),
        bought: day === 0 ? bought : [],
        games: [lostGame(account), lostGame(account), lostGame(account)],
        reset: at + DAY - HOUR,
      });
    }),
    untouched: { upgradeLevels: start.upgradeLevels },
    measured: {
      account: start,
      baseDamage: SAMPLE_BASE_DAMAGE,
      serverCost: null,
    },
    games: 500,
  };
};
