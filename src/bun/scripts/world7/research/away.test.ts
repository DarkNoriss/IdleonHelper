// Switching AUTO for a Script that leaves the character's map (#411): a click
// switches it over, so one click too many undoes the one before.
import { describe, expect, test } from "bun:test";
import type { RawJson } from "../../../../types/raw-json";
import { keepAuto } from "../../game-nav/auto";
import { createSim, type SimOptions } from "./testing/game-sim";

const sim = (options: Partial<SimOptions>) =>
  createSim(
    { map: 305, rolls: 0, missing: [], ...options },
    () => ({}) as RawJson
  );

const clicks = ({ calls }: ReturnType<typeof sim>): number =>
  calls.filter(({ op }) => op === "click").length;

describe("switching AUTO", () => {
  test("a change the button shows late gets no second click", async () => {
    for (const autoShowsMs of [0, 700, 1200, 1900]) {
      const run = sim({ autoShowsMs });
      await keepAuto(run.deps, "off");
      expect(run.state.auto).toBe("off");
      expect(clicks(run)).toBe(1);
    }
  });

  test("a click the game does not take is sent again after two seconds", async () => {
    const run = sim({ lostAutoClicks: 2 });
    const start = run.deps.now();
    await keepAuto(run.deps, "off");
    expect(run.state.auto).toBe("off");
    expect(clicks(run)).toBe(3);
    expect(run.deps.now() - start).toBeGreaterThanOrEqual(4000);
  });

  test("three clicks that do not show end it by name", async () => {
    const run = sim({ lostAutoClicks: 9 });
    await expect(keepAuto(run.deps, "off")).rejects.toThrow(
      "AUTO could not be turned off: 3 clicks did not show"
    );
    expect(clicks(run)).toBe(3);
  });

  test("the two seconds are by the clock, slow looks included", async () => {
    const run = sim({ lostAutoClicks: 9, lookMs: 500 });
    const start = run.deps.now();
    await expect(keepAuto(run.deps, "off")).rejects.toThrow("3 clicks");
    expect(run.deps.now() - start).toBeLessThan(12_000);
  });

  test("AUTO that is right already gets no click", async () => {
    const run = sim({ auto: "off" });
    await keepAuto(run.deps, "off");
    expect(clicks(run)).toBe(0);
  });
});
