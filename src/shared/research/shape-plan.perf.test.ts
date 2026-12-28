// How much work a Grid shape plan is on the largest account: its steps are
// counted, not timed, so the load of the PC does not change the verdict (ADR
// 0043). It takes seconds, so `bun run test:perf` runs it, not the gate.
// It guards the planner's work, not a thread's 50 ms (ADR 0014): that is
// planning-thread.perf.test.ts and research-page.perf.test.ts.
import { afterEach, describe, expect, it, spyOn } from "bun:test";
import * as rules from "./rules";
import { planShapes } from "./shape-plan";
import * as shapes from "./shapes";
import { OBSERVATIONS } from "./tables";
import { KNOWN, MULTIPLIER, RESEARCH } from "./testing/known-account";

/** What one plan may take of each step: half as much again as was counted
 *  on 2026-12-29: 306, 194, 6440 and 377,205. */
const MOST = {
  /** Grids scored, by the search for the places and by that for the moves. */
  scores: 459,
  /** Searches for the best Lenses, to value a level of Insight. */
  lensSearches: 291,
  /** Moves played, each once by either reading. */
  movesPlayed: 9660,
  /** Places looked at, the first time a thread asks for a shape. */
  placesLookedAt: 565_807,
};

const steps = {
  scores: spyOn(rules, "expPerHour"),
  lensSearches: spyOn(rules, "lensValues"),
  movesPlayed: spyOn(shapes, "playSteps"),
  placesLookedAt: spyOn(shapes, "touchedSquares"),
};

afterEach(() => {
  for (const step of Object.values(steps)) {
    step.mockRestore();
  }
});

describe("a level 110 account with ten Grid shapes and every Observation found", () => {
  it("has its shape plan within its bound of steps", () => {
    const start = performance.now();
    const plan = planShapes(
      {
        multiplier: MULTIPLIER,
        account: {
          ...KNOWN,
          level: 110,
          observations: KNOWN.observations.map((observation, o) => ({
            ...observation,
            found: o < OBSERVATIONS.length,
          })),
        },
        shapes: RESEARCH.shapes.slice(0, 10),
      },
      "7 days"
    );
    const took = performance.now() - start;
    const counted = {
      scores: steps.scores.mock.calls.length,
      lensSearches: steps.lensSearches.mock.calls.length,
      movesPlayed: steps.movesPlayed.mock.calls.length,
      placesLookedAt: steps.placesLookedAt.mock.calls.length,
    };
    console.log(
      `the shape plan: ${took.toFixed(0)} ms, not bounded; steps`,
      counted
    );
    // Zero would mean that the count no longer sees the planner.
    expect(Object.values(counted)).not.toContain(0);
    const over = Object.entries(counted).filter(
      ([step, count]) => count > MOST[step as keyof typeof MOST]
    );
    expect(over).toEqual([]);
    expect(plan).toMatchObject({ asPlanned: true, proven: true });
  }, 60_000);
});
