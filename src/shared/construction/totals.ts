/** The three totals beside the Cog board, as the game prints them, against
 *  what the rules give for a layout (ADR 0065). */
import type { ConstructionSave } from "@/types/construction-save";
import { type ConstructionCogs, layCogs, type Rates } from "./rules";

/** "Player XP Bonus" is the percent every Player cog's EXP is raised by, not
 *  what they earn. */
export const TOTALS = ["buildRate", "playerExp", "flaggyRate"] as const;
export type Total = (typeof TOTALS)[number];

export const TOTAL_NAMES: Record<Total, string> = {
  buildRate: "build rate",
  playerExp: "Player XP bonus",
  flaggyRate: "Flaggy rate",
};
export type BoardTotals = Record<Total, number>;

/** What a printed number can stand for: the game cuts it to three or four
 *  digits. */
export type Printed = { from: number; to: number };

const UNITS = ["", "K", "M", "B", "T", "Q", "QQ"];

/** "1.04QQ", "15.9Q", "812" or "1.09e21" by the game's own rounding: up, and
 *  down for a number without a unit and one with an "e". Null for anything
 *  else. */
export const printedNumber = (text: string): Printed | null => {
  const [, digits, unit, power] =
    /^(\d+(?:\.\d{1,2})?)(?:(K|M|B|T|QQ?)|e(\d+))?$/.exec(text) ?? [];
  if (digits === undefined) {
    return null;
  }
  const value = Number(digits);
  if (power !== undefined) {
    const by = 10 ** Number(power);
    return { from: value * by, to: (value + 0.01) * by };
  }
  if (unit === undefined) {
    return digits.includes(".") ? null : { from: value, to: value + 1 };
  }
  const by = 1000 ** UNITS.indexOf(unit);
  const step = value < 10 ? 0.01 : value < 100 ? 0.1 : 1;
  return { from: (value - step) * by, to: value * by };
};

/** A number as the game prints it on this screen: up, and down for one
 *  without a unit and one with an "e". */
export const gameNumber = (n: number): string => {
  if (n < 1000) {
    return String(Math.floor(n));
  }
  const power = Math.floor(Math.log10(n));
  if (power >= 21) {
    return `${Math.floor((n / 10 ** power) * 100) / 100}e${power}`;
  }
  const unit = Math.floor(power / 3);
  const step = 10 ** (2 - (power % 3));
  // The game's own sum can lie a hair above a round number.
  const digits = Math.ceil((n / 1000 ** unit) * step - 1e-9) / step;
  return `${digits}${UNITS[unit]}`;
};

/** The rules' number may be this much off. */
const NEAR = 0.01;

export const agreesWith = (number: number, { from, to }: Printed): boolean =>
  number >= from * (1 - NEAR) && number <= to * (1 + NEAR);

/** Per pick of the Yellow Jellyfish. */
const JELLYFISH_EXP = 0.15;

/** The totals of a layout, or what the Save lacks for one of them. */
export const boardTotals = (
  save: Pick<ConstructionSave, "bonuses">,
  account: ConstructionCogs,
  layout: ArrayLike<number>
): BoardTotals | { unknown: string } => {
  const { jellyfishExp } = save.bonuses;
  if (account.unknown.gemFlaggyRate) {
    return { unknown: "the gem shop's part of the Flaggy rate" };
  }
  if (jellyfishExp === null) {
    return { unknown: "the Yellow Jellyfish's part of the EXP" };
  }
  const board = layCogs(account, layout);
  const { buildRate, flaggyRate }: Rates = board.rates();
  const { boardExp, sideColumns } = board.percents();
  return {
    buildRate,
    playerExp:
      boardExp *
      (1 + sideColumns.constructionExp / 100) *
      (1 + JELLYFISH_EXP * jellyfishExp),
    flaggyRate,
  };
};
