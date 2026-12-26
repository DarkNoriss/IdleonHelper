// One job of Alchemy (#709). It is worked out before anything is clicked, and
// done in an open Alchemy: once by a one-use mode, which opens and closes it,
// or in its turn by Alchemy Auto.

import type { Rise } from "../../../../shared/alchemy/cycle-summary";
import { watchFrozen } from "../../_shared/frozen-game";
import type { AlchemyMemory } from "./memory";
import { saveToBuyBy } from "./save-to-buy-by";
import { inAlchemy, type ModeDeps } from "./way-in";

/** What came of a job, also of one that was stopped or failed. */
export type JobReport = {
  /** Why it did no more. */
  why: string;
  /** How many purchases, moves or looks came through. */
  did: number;
  /** What was left out as the screen could not be told. */
  leftOut: number;
  rose: Rise[];
};

export type Job<Deps> = {
  /** With Alchemy open. It throws when it cannot go on. */
  play: (inside: Deps) => Promise<void>;
  /** Says it in the log as well: called once, however `play` ended. */
  report: () => JobReport;
};

/** Nothing to do, which it has said in the log. Not known is when the Save does
 *  not tell. */
export type NoJob = { nothing: string; isKnown: boolean };

/** Works a job out. It sends no input. */
export type Prepare<Deps> = (deps: Deps) => Promise<Job<Deps> | NoJob>;

/** The one-use mode of a job: waits for a Save to go by, and opens and closes
 *  Alchemy when there is something to do. */
export const runOnce = async <
  Deps extends ModeDeps & { memory: AlchemyMemory },
>(
  given: Deps,
  prepare: Prepare<Deps>
): Promise<void> => {
  const deps: Deps = { ...given, game: watchFrozen(given.game) };
  if ((await saveToBuyBy(deps)) === null) {
    return;
  }
  const job = await prepare(deps);
  if ("nothing" in job) {
    return;
  }
  try {
    await inAlchemy(deps, job.play);
  } finally {
    // Also of a Run that was stopped or failed: what it did stays done.
    job.report();
  }
};
