// The dashboard's thread stays free while the Particle upgrades are weighed
// (ADR 0014), timed: `bun run test:perf` runs it, not the gate (ADR 0043).
// particles-blocked.test.ts checks the same without a clock.
import { afterAll, expect, it } from "bun:test";
import { DEFAULT_BUBBLE_WISHES } from "@/shared/alchemy/bubble-order";
import { BUBBLES } from "@/shared/alchemy/bubbles";
import type { ParticleStock } from "@/shared/alchemy/particle-upgrades";
import { levelsOf } from "@/shared/alchemy/testing/bubble-levels";
import { longestHold, steadyHold } from "@/shared/testing/steady-hold";
import { createBlockedReader } from "./particles-blocked-off-thread";

const reader = createBlockedReader();
afterAll(() => reader.dispose());

const none = { least: 0, most: 0 };

/** Every Bubble found and open, and nothing to pay with: each is weighed. */
const stock: ParticleStock = {
  levels: levelsOf(Object.fromEntries(BUBBLES.map(({ name }) => [name, 2000]))),
  extraLevels: none,
  discounts: {
    bargain: [none, none, none, none],
    costBoost: [none, none, none, none],
    barleyBrew: none,
    undevelopedCosts: none,
    tags: 0,
    achievement: false,
  },
  upgradesLeft: 100,
  particles: 0,
  liquids: [0, 0, 0, 0],
};

const job = { stock, wishes: DEFAULT_BUBBLE_WISHES };

it("never holds the thread for 50 ms while the Bubbles are weighed", async () => {
  expect(await reader.ask(job)).toBe("tooFewParticles");
  expect(
    await steadyHold("longest hold while the Bubbles are weighed", 50, () =>
      longestHold(() => reader.ask(job))
    )
  ).toBeLessThan(50);
});
