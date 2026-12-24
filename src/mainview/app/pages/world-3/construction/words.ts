// The Construction page's words for numbers and places.
import { notateNumber } from "@/lib/notateNumber";
import type { Rates } from "@/shared/construction/rules";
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

const TIMES = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** What a rate becomes, as "x1.78"; "" from a rate of nothing. */
export const timesText = (now: number, then: number): string =>
  now > 0 ? `x${TIMES.format(then / now)}` : "";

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

const SIDE_SQUARE = 89;
export const SIDE_COLUMNS_LOCKED = `The Side columns are locked: they open with the first level of Grid square ${squareAt(SIDE_SQUARE)}, ${SQUARES.get(SIDE_SQUARE)!.name}, of Research in World 7`;
export const SIDE_COLUMNS_UNKNOWN =
  "The Save does not say whether the Side columns are unlocked";
