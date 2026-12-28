// The search for a safe Lens press runs on the Bun main thread, between the
// waits of a Script (ADR 0014), and gives the thread back between the Lenses it
// works out. A wall-clock bound, so `bun run test:perf` runs it, not the gate
// (ADR 0043).

import { expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import {
  checkedStep,
  type RateBasis,
} from "../../../../shared/research/lens-job";
import type { LensStep } from "../../../../shared/research/lens-moves";
import {
  KNOWN,
  RESEARCH,
} from "../../../../shared/research/testing/known-account";
import type { RawJson } from "../../../../types/raw-json";
import type { Lens } from "../../../../types/research";
import { createPlayer } from "./lens-player";
import { createLensSim } from "./testing/lens-sim";

/** ADR 0014: the most the Bun main thread computes in one go. */
const BUDGET_MS = 50;
const MULTIPLIER = 779.67;

test("the main thread keeps answering while a press is looked for among Lenses that can lie anywhere", async () => {
  const basis: RateBasis = { account: KNOWN, multiplier: MULTIPLIER };
  // All lie over each other on the clipboard and the game loses every drag, so
  // each move has more places to look out for than the one before.
  let lenses: Lens[] = RESEARCH.lenses.map((lens, i) => ({
    ...lens,
    observation: null,
    x: 760 + i,
    y: 300,
  }));
  const { deps, state } = createLensSim({
    account: KNOWN,
    lenses,
    multiplier: MULTIPLIER,
    save: () => sampleSave as unknown as RawJson,
    stuck: [...lenses.keys()],
  });
  state.open = true;

  /** The longest it computed between two waits. */
  let longest = 0;
  /** Waits that only give the thread back. */
  let rests = 0;
  let from = 0;
  const pause = async (ms: number): Promise<void> => {
    longest = Math.max(longest, performance.now() - from);
    rests += ms === 0 ? 1 : 0;
    await new Promise((resolve) => setTimeout(resolve, 0));
    from = performance.now();
  };
  const player = createPlayer({ ...deps, wait: pause }, () => {});
  player.begin(basis);
  from = performance.now();
  for (const [slot, { kind }] of lenses.entries()) {
    const step: LensStep = { slot, kind: kind!, from: null, to: 13 };
    // As a put-back is checked, and then as a move of the plan.
    checkedStep(basis, player.ways(lenses), step);
    await pause(1);
    const checked = checkedStep(basis, [lenses], step);
    ({ lenses } = await player.play(lenses, checked));
  }
  await pause(1);
  console.log(
    `${rests} times the thread was given back, at most ${longest.toFixed(1)} ms in one go`
  );
  // More than one for each press: also between the Lenses it can take.
  expect(rests).toBeGreaterThan(8 * lenses.length);
  expect(longest).toBeLessThan(BUDGET_MS);
}, 60_000);
