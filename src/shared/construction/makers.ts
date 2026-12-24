/** The four makers of new Cogs: the Construction level a character must be
 *  above, and the two numbers of the price.
 *  @see docs/game-data/construction.md#new-cogs */
export const COG_MAKERS = [
  { name: "nooby", aboveLevel: 0, base: 30, growth: 2 },
  { name: "decent", aboveLevel: 14, base: 200, growth: 3 },
  { name: "superb", aboveLevel: 39, base: 1500, growth: 4 },
  { name: "ulti", aboveLevel: 69, base: 10_000, growth: 5 },
] as const;

/** The most Cogs that can wait at one maker. */
export const MOST_WAITING = 100;

/** How many Cogs wait at a maker with this much progress. */
export const cogsWaiting = (
  { base, growth }: { base: number; growth: number },
  progress: number
): number => {
  let waiting = 0;
  while (waiting < MOST_WAITING && base * growth ** waiting <= progress) {
    waiting++;
  }
  return waiting;
};
