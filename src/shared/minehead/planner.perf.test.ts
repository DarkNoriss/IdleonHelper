// Minehead's two searches, timed: `bun run test:perf` runs it, not the gate
// (ADR 0043). The bounds are ADR 0074's, on a quiet machine.
import { expect, it } from "bun:test";
import { toldTime } from "../testing/told-time";
import { type BuyPlan, planBuys } from "./buy-plan";
import { gameKit, startGame } from "./game";
import { choosePlayRule } from "./play-rule";
import { nextOpponent, opponentHp } from "./rules";
import { LARGEST } from "./testing/kits";
import { SAMPLE, SAMPLE_BASE_DAMAGE } from "./testing/sample-account";

it("chooses a Play rule for the largest kit within 1 s", () => {
  // Warm, as the worker is after its first Turn
  const game = startGame(LARGEST, 1e12, 5);
  choosePlayRule(LARGEST, game);
  const start = performance.now();
  choosePlayRule(LARGEST, game);
  expect(
    toldTime("Play rule, largest kit", performance.now() - start, 1000)
  ).toBeLessThan(1000);
});

it("chooses a Play rule for a hopeless game within 1 s", () => {
  const kit = gameKit(SAMPLE.account, SAMPLE.outside)!;
  const hp = opponentHp(nextOpponent(20)) / SAMPLE_BASE_DAMAGE;
  const start = performance.now();
  choosePlayRule(kit, startGame(kit, hp));
  expect(
    toldTime("Play rule, hopeless game", performance.now() - start, 1000)
  ).toBeLessThan(1000);
});

// The first of the currency, where also the order must be the same
it("buys the same in the same order with the short search as with the full one", () => {
  const less = { ...SAMPLE, mineCurrency: 100_000 };
  const plans = (["short", "full"] as const).map((search) => {
    const { buys, savingFor } = planBuys(less, { search })!;
    return [...buys, savingFor!].map(({ upgrade, level }) => [upgrade, level]);
  });
  expect(plans[0]).toEqual(plans[1]!);
  expect(plans[0]!.length).toBeGreaterThan(2);
}, 120_000);

it("spends the Sample Save's whole Mine Currency within 90 s, as the full search does", () => {
  const start = performance.now();
  const plan = planBuys(SAMPLE)!;
  expect(
    toldTime("short search", performance.now() - start, 90_000)
  ).toBeLessThan(90_000);
  // Two buys worth almost the same may change places
  const bought = ({ buys }: BuyPlan) =>
    buys.map(({ upgrade, level }) => `${upgrade} to ${level}`).sort();
  expect(bought(plan)).toEqual(bought(planBuys(SAMPLE, { search: "full" })!));
}, 600_000);
