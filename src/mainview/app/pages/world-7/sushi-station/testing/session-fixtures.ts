// Fixture Cycle summaries for the Auto session view's tests (#254): made-up
// numbers, no account values.
import type { CycleSummary } from "@/shared/sushi/cycle-summary";

/** A local clock time on a fixed day, so the strip's times read the same anywhere. */
export const at = (h: number, m: number) =>
  new Date(2026, 11, 19, h, m).getTime();

/** One Cycle summary with quiet defaults; each fixture states what it tests. */
export const cycle = (over: Partial<CycleSummary> = {}): CycleSummary => ({
  start: at(10, 0),
  end: at(10, 2),
  result: "done",
  progressBefore: 1e6,
  progressAfter: 1.2e6,
  highestTier: 40,
  newTiers: [],
  bestComboBefore: 692,
  bestComboAfter: 692,
  cycleCombo: 310,
  bucks: 5e9,
  bucksPerHour: 2e8,
  fuel: 1e9,
  bottleneck: "fuel",
  cooks: 6,
  merges: 9,
  windLifts: 3,
  saltLifts: 0,
  creations: [{ tier: 36, count: 6 }],
  upgradesBought: [],
  fireChanges: [],
  slotMoves: { done: 0, deferred: 0 },
  shakersUsed: [],
  unreadable: [],
  knowledgeLevels: [],
  recordHold: null,
  nextCycleAt: at(10, 30),
  nextCycleWhy: "fuel for the next Cook",
  ...over,
});

/** Three Cycles: a quiet one, one with a new Tier, a record and purchases, one with Knowledge. */
export const threeCycles = (): CycleSummary[] => [
  cycle(),
  cycle({
    start: at(10, 30),
    end: at(10, 33),
    progressBefore: 1.2e6,
    progressAfter: 1.5e6,
    highestTier: 41,
    newTiers: [41],
    bestComboAfter: 900,
    cycleCombo: 900,
    upgradesBought: [
      { id: 39, level: 1 },
      { id: 0, level: 12 },
    ],
    nextCycleAt: at(11, 0),
  }),
  cycle({
    start: at(11, 0),
    end: at(11, 3),
    progressBefore: 1.5e6,
    progressAfter: 2e6,
    highestTier: 41,
    bestComboBefore: 900,
    bestComboAfter: 900,
    bucksPerHour: 3e8,
    knowledgeLevels: [
      { tier: 60, levels: 2 },
      { tier: 61, levels: 1 },
    ],
    nextCycleAt: at(11, 30),
  }),
];
