/** Words in Sushi log lines and steps. */

/** `n` and `word`, with an `s` unless `n` is 1: "1 Cook", "2 Merges". */
export const plural = (n: number, word: string): string =>
  `${n} ${word}${n === 1 ? "" : "s"}`;
