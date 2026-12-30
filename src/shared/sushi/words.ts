/** Words in Sushi log lines and steps. */

/** `n` and `word`, with an `s` unless `n` is 1: "1 Cook", "2 Merges"; `many`
 *  is the plural where an `s` does not make it. */
export const plural = (n: number, word: string, many = `${word}s`): string =>
  `${n} ${n === 1 ? word : many}`;
