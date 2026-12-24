import type { ConstructionCycleSummary } from "../cycle-summary";

/** A Construction Cycle that did nothing, for tests. */
export const sampleCycle = (
  start: number,
  edit: Partial<ConstructionCycleSummary> = {}
): ConstructionCycleSummary => ({
  start,
  end: start + 60_000,
  ended: "done",
  why: null,
  asked: "all",
  jobs: [],
  failed: [],
  goal: "auto",
  weights: null,
  screen: null,
  rates: null,
  drags: 0,
  lost: 0,
  off: [],
  collected: { jewel: 0, byMaker: [0, 0, 0, 0], unknown: 0 },
  trashed: 0,
  freeSpares: null,
  finished: [],
  paid: [],
  missingSalts: [],
  fullHeld: [],
  flags: [],
  opened: [],
  saved: { gameClock: null, buildings: [] },
  leaves: null,
  ...edit,
});
