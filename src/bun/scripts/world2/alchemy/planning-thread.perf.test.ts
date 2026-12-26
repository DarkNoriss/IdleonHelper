// The Alchemy Script's planning off the Bun main thread (ADR 0014), timed with
// every Bubble found and a day that cannot all be paid, which is the dearest to
// plan. A wall-clock bound, so `bun run test:perf` runs it, not the gate (ADR
// 0043).

import { afterAll, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { particleStockOf } from "../../../../shared/alchemy/particle-upgrades";
import {
  ALCHEMY_DEFAULTS,
  wishesOf,
} from "../../../../shared/alchemy/settings";
import {
  longestHold,
  steadyHold,
} from "../../../../shared/testing/steady-hold";
import type { RawJson } from "../../../../types/raw-json";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createAlchemyMemory } from "./memory";
import { createAlchemyPlanning } from "./planning-thread";
import { alchemySave } from "./testing/alchemy-save";

/** ADR 0014: the most the Bun main thread computes in one go. */
const BUDGET_MS = 50;

const planning = createAlchemyPlanning({
  workerPath: new URL(
    "../../../workers/alchemy-planning.worker.ts",
    import.meta.url
  ),
  log: () => {},
});
afterAll(() => planning.dispose());

const everyBubble = Object.fromEntries(
  Array.from({ length: 140 }, (_, i) => [i, 500])
);

test("the main thread keeps answering while the Particle upgrades are planned", async () => {
  const alchemy = createAlchemyMemory().account(
    alchemySave({
      levels: everyBubble,
      left: 200,
      particles: 60_000,
      builtAt: 1,
    }),
    1
  )!;
  expect(
    await steadyHold("the Particle upgrades planned", BUDGET_MS, () =>
      longestHold(
        () =>
          planning.answer(
            {
              ask: "particles",
              stock: particleStockOf(alchemy),
              wishes: wishesOf(ALCHEMY_DEFAULTS),
            },
            createCancellationToken()
          ),
        1
      )
    )
  ).toBeLessThan(BUDGET_MS);
}, 60_000);

test("the main thread keeps answering while the normal upgrades are planned", async () => {
  const alchemy = createAlchemyMemory().account(
    sampleSave as unknown as RawJson,
    1
  )!;
  expect(
    await steadyHold("the normal upgrades planned", BUDGET_MS, () =>
      longestHold(
        () =>
          planning.answer(
            {
              ask: "bubbles",
              alchemy: {
                ...alchemy,
                bubbleLevels: alchemy.bubbleLevels.map((row) =>
                  row.map(() => 60)
                ),
              },
              wishes: wishesOf(ALCHEMY_DEFAULTS),
              particleUpgradesADay: 200,
              leftOut: new Set(),
            },
            createCancellationToken()
          ),
        1
      )
    )
  ).toBeLessThan(BUDGET_MS);
}, 60_000);

test("the main thread keeps answering while the posts are planned", async () => {
  const alchemy = createAlchemyMemory().account(
    sampleSave as unknown as RawJson,
    1
  )!;
  expect(
    await steadyHold("the posts planned", BUDGET_MS, () =>
      longestHold(
        () =>
          planning.answer(
            {
              ask: "posts",
              alchemy,
              wishes: wishesOf(ALCHEMY_DEFAULTS),
              particleUpgradesADay: 200,
              sigilsCharge: true,
            },
            createCancellationToken()
          ),
        1
      )
    )
  ).toBeLessThan(BUDGET_MS);
}, 60_000);

test("the main thread keeps answering while Cap and Rate are planned", async () => {
  const alchemy = createAlchemyMemory().account(
    sampleSave as unknown as RawJson,
    1
  )!;
  expect(
    await steadyHold("Cap and Rate planned", BUDGET_MS, () =>
      longestHold(
        () =>
          planning.answer(
            {
              ask: "liquids",
              alchemy,
              wishes: wishesOf({ ...ALCHEMY_DEFAULTS, poursOverflow: true }),
              particleUpgradesADay: 200,
              caps: [1000, 1000, 1000, 1000],
            },
            createCancellationToken()
          ),
        1
      )
    )
  ).toBeLessThan(BUDGET_MS);
}, 60_000);

test("the main thread keeps answering while Alchemy Auto looks", async () => {
  const alchemy = createAlchemyMemory().account(
    sampleSave as unknown as RawJson,
    1
  )!;
  expect(
    await steadyHold("what is due looked at", BUDGET_MS, () =>
      longestHold(
        () =>
          planning.answer(
            {
              ask: "look",
              alchemy,
              wishes: wishesOf(ALCHEMY_DEFAULTS),
              prismaOrder: ALCHEMY_DEFAULTS.prismaOrder,
              particleUpgradesADay: 200,
              sigilsCharge: true,
              areSigilsRaised: false,
              leftOut: new Set(),
              coins: { atFirstLook: 1e6, spent: 0 },
              builtAt: 1,
              now: 1,
            },
            createCancellationToken()
          ),
        1
      )
    )
  ).toBeLessThan(BUDGET_MS);
}, 60_000);

test("what the Script reads of a Save on the main thread is short", () => {
  const memory = createAlchemyMemory();
  const started = performance.now();
  memory.account(sampleSave as unknown as RawJson, 1);
  expect(performance.now() - started).toBeLessThan(BUDGET_MS);
});
