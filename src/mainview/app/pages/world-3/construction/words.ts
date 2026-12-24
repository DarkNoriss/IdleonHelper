// The Construction page's words for numbers and places.
import { notateNumber } from "@/lib/notateNumber";
import {
  BOARD_PLACES,
  COLUMNS,
  type Rates,
  SIDE_FROM,
  SPARE_FROM,
} from "@/shared/construction/rules";
import { SQUARES, squareAt } from "@/shared/research/tables";
import type { AtLeast } from "@/types/construction-save";

export const count = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;

export const and = (parts: readonly string[]): string =>
  parts.length < 2
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;

const DECIMAL = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** As the game writes it, but a small one with a decimal and never as 0. */
export const amount = (n: number): string =>
  n > 0 && n < 0.1
    ? "under 0.1"
    : n < 100
      ? DECIMAL.format(n)
      : notateNumber(n);

/** A count that is spent or compared, in full. */
export const whole = (n: number): string => n.toLocaleString("en-US");

export const atLeastText = ({ atLeast, exact }: AtLeast): string =>
  exact ? String(atLeast) : `at least ${atLeast}`;

export const percent = (n: number): string => `${DECIMAL.format(n)}%`;

/** How full, rounded down: 100% is only what is full. */
export const filledText = (filled: number, price: number): string => {
  const share = (filled / price) * 100;
  return filled > 0 && share < 0.1
    ? "under 0.1%"
    : `${DECIMAL.format(Math.floor(share * 10) / 10)}%`;
};

const DAY = 24;
const MONTH = (365 / 12) * DAY;
const YEAR = 365 * DAY;

export const span = (hours: number): string => {
  const [unit, name] =
    hours < 1
      ? [1 / 60, "minute"]
      : hours < 2 * DAY
        ? [1, "hour"]
        : hours < 2 * MONTH
          ? [DAY, "day"]
          : hours < 2 * YEAR
            ? [MONTH, "month"]
            : [YEAR, "year"];
  const n = Math.max(1, Math.round(hours / unit));
  return `${n.toLocaleString("en-US")} ${name}${n === 1 ? "" : "s"}`;
};

export const RATE_NAMES: Record<keyof Rates, string> = {
  buildRate: "build rate",
  constructionExp: "Construction EXP",
  flaggyRate: "Flaggy rate",
};

/** Of Spare places, in the game. */
const PAGE = 15;

/** Where a place of `CogO` is: on the Cog board, in a Side column or a Spare
 *  place. */
export const placeText = (place: number): string => {
  if (place < BOARD_PLACES) {
    return `row ${Math.floor(place / COLUMNS) + 1}, column ${(place % COLUMNS) + 1}`;
  }
  if (place < SIDE_FROM) {
    const spare = place - SPARE_FROM;
    return `page ${Math.floor(spare / PAGE) + 1}, place ${(spare % PAGE) + 1}`;
  }
  const k = place - SIDE_FROM;
  return `${k < 12 ? "left" : "right"} Side column, place ${(k % 12) + 1}`;
};

const SIDE_SQUARE = 89;
export const SIDE_COLUMNS_LOCKED = `The Side columns are locked: they open with the first level of Grid square ${squareAt(SIDE_SQUARE)}, ${SQUARES.get(SIDE_SQUARE)!.name}, of Research in World 7`;
export const SIDE_COLUMNS_UNKNOWN =
  "The Save does not say whether the Side columns are unlocked";
