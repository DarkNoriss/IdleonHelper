/**
 * Coins as the game shows them: from the lowest coin up, 100 of one are one of
 * the next, and only the five highest show. From the game's `organizeCoinTXT`.
 */
export type ShownCoins = {
  /** The highest coin that shows, 0 is the lowest there is. */
  highest: number;
  /** 0 to 99 of each, from the highest down. */
  counts: number[];
};

const TIERS = 25;
const MOST_SHOWN = 5;
/** Above this the game leaves out the lowest coin. */
const LONGEST = 1e10;

export const shownCoins = (amount: number): ShownCoins => {
  let rest = amount;
  let lowest = 0;
  while (lowest < TIERS - 1 && rest > LONGEST) {
    // One at a time as the game does it, so that the last digit rounds alike.
    rest /= 100;
    lowest++;
  }
  const digits = `${Math.floor(rest)}`.slice(0, 2 * MOST_SHOWN);
  const counts: number[] = [];
  for (let end = digits.length; end > 0; end -= 2) {
    counts.unshift(Number(digits.slice(Math.max(0, end - 2), end)));
  }
  return { highest: lowest + counts.length - 1, counts };
};
