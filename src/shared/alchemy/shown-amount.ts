/**
 * An amount as the game prints it on the Alchemy screens: rounded up to three
 * digits and shortened, "2.11K". From the game's `NotateNumber`, "Big".
 */
const UNITS = [
  { from: 1e3, unit: "K" },
  { from: 1e6, unit: "M" },
  { from: 1e9, unit: "B" },
  { from: 1e12, unit: "T" },
  { from: 1e15, unit: "Q" },
  { from: 1e18, unit: "QQ" },
] as const;

/** From here on it is "1.23e21". */
const EXPONENT_FROM = 1e21;
/** What the game divides by for its log of 10, not quite the true one. */
const LOG_OF_10 = 2.302_59;

export const shownAmount = (amount: number): string => {
  if (amount < 1e3) {
    return `${Math.floor(amount)}`;
  }
  if (amount >= EXPONENT_FROM) {
    const exponent = Math.floor(Math.log(amount) / LOG_OF_10);
    return `${Math.floor((amount / 10 ** exponent) * 100) / 100}e${exponent}`;
  }
  const { from, unit } = UNITS.findLast((one) => amount >= one.from)!;
  // In the game's own order, so that the last digit rounds as it does there.
  const digits = amount < from * 10 ? 100 : amount < from * 100 ? 10 : 1;
  return `${Math.ceil(amount / (from / digits)) / digits}${unit}`;
};

const TIMES = new Map<string, number>(
  UNITS.map(({ from, unit }) => [unit, from])
);

/** How much a printed amount can be over the true one: its last digit. */
export const shownStep = (amount: number): number =>
  amount < 1e3 ? 0 : 10 ** (Math.floor(Math.log10(amount)) - 2);

/** What a printed amount stands for: at most a digit more than the true one. */
export const amountShown = (shown: string): number => {
  const [, digits, unit = ""] = /^([\d.]+)([A-Z]*)$/.exec(shown) ?? [];
  return digits === undefined
    ? Number(shown)
    : Number(digits) * (TIMES.get(unit) ?? 1);
};
