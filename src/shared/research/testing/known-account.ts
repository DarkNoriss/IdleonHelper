import { parseResearch } from "@/parsers/research";
import type { GridSquare } from "@/types/research";
import sampleSave from "../../../../docs/game-data/sample-save.json";
import {
  expPerHour,
  lensSum,
  type OutsideMultiplier,
  type ResearchAccount,
  type ResearchBonuses,
  splitMultiplier,
} from "../rules";

/** Every bonus the known account's rates use, 0 where it has none. */
export const KNOWN_BONUSES: ResearchBonuses = {
  kingDoot: 1,
  companion55: 0,
  cloud71: 1,
  cloud72: 0,
  cloud76: 0,
  sushi53: 0,
  emporium46: 1,
  jelly7: 40,
  jelly25: 0,
  stickers: 12,
  crowns: 26,
  event37: 0,
  superbit62: 0,
  menagerie22: 0,
  button0: 40,
};

export const RESEARCH = parseResearch(sampleSave)!;

/** The account of the known Save, whose rates were read on screen. */
export const KNOWN: ResearchAccount = {
  level: RESEARCH.activeCharacter!.level!,
  exp: RESEARCH.activeCharacter!.exp!,
  squares: RESEARCH.squares,
  observations: RESEARCH.observations,
  lenses: RESEARCH.lenses,
  bonuses: KNOWN_BONUSES,
};

/** By slot: good for the EXP of today, so a plan's investment lowers it. */
const LENSES_FOR_TODAY = [10, 10, 9, 8, 9, 5, 8, 5, 4, 4, 2, 7, 1, 2];

/** `account` with 11 Observations found and all the Lenses on them: planned as
 *  the full account is, in a fraction of the time (#653). */
export const withFewFound = (account: ResearchAccount): ResearchAccount => ({
  ...account,
  observations: account.observations.map((one, o) => ({
    ...one,
    found: o < 11,
  })),
  lenses: account.lenses.map((lens, slot) => ({
    ...lens,
    observation: LENSES_FOR_TODAY[slot]!,
  })),
});

/** `account` with some Grid squares changed. */
export const withSquares = (
  account: ResearchAccount,
  changes: Record<number, Partial<GridSquare>>
): ResearchAccount => ({
  ...account,
  squares: account.squares.map((square, i) => ({ ...square, ...changes[i] })),
});

/** `account` with the Grid shape that owns each square changed. */
export const withOwners = (
  account: ResearchAccount,
  owners: Record<number, number | null>
): ResearchAccount =>
  withSquares(
    account,
    Object.fromEntries(
      Object.entries(owners).map(([i, shape]) => [i, { shape }])
    )
  );

/** The rate on screen, and the Additive part two shape layouts gave (#365). */
export const SCREEN_RATE = 13_305_367;
export const ADDITIVE_PART = 1639.0564;
export const MULTIPLIER: OutsideMultiplier = splitMultiplier(KNOWN, {
  multiplier: SCREEN_RATE / lensSum(KNOWN).value,
  additivePart: ADDITIVE_PART,
}).value;

export const rate = (account: ResearchAccount): number =>
  expPerHour(account, MULTIPLIER).value;

/** The known Research grid with no shape on it, 3 to 7 Observations and 1 to 5
 *  Lenses, the same for the same seed. For 9 and 13 one Run for the Lenses and
 *  then one for the Grid shapes do not place the best layout. */
export const ofFewLenses = (seed = 13): ResearchAccount => {
  const few = withFewFound(KNOWN);
  let state = seed * 7919;
  const next = (below: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return Math.floor((state / 2 ** 31) * below);
  };
  const count = 3 + next(5);
  const observations = few.observations.map((one, o) => ({
    ...one,
    found: o < count,
    insightLevel: next(12),
    insightExp: 0,
  }));
  const most = 1 + next(5);
  return {
    ...few,
    observations,
    lenses: few.lenses
      .filter((_, i) => i % 3 === seed % 3)
      .slice(0, most)
      .map(({ kind }, i) => ({ kind, observation: i % count })),
    level: 60 + next(50),
    squares: few.squares.map((square) => ({ ...square, shape: null })),
  };
};
