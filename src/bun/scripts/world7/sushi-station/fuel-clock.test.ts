import { describe, expect, test } from "bun:test";
import { createFuelClock } from "./fuel-clock";

const HOUR = 3_600_000;

describe("fuel clock (#257)", () => {
  test("the fuel at a time is the anchor's plus the generation since, at most the cap", () => {
    const clock = createFuelClock({ fuel: 10, at: 0 }, () => 3_600, 100);
    expect(clock.at(0)).toBe(10);
    // 3,600 an hour: 1 a second.
    expect(clock.at(5_000)).toBe(15);
    expect(clock.at(HOUR)).toBe(100);
  });

  test("a time before the anchor counts no generation", () => {
    const clock = createFuelClock({ fuel: 10, at: 1_000 }, () => 3_600, 100);
    expect(clock.at(0)).toBe(10);
  });

  test("a look at the anchor's own time takes the generation from then (#293): a Board read in the same ms as a Cook's count still counts from its read", () => {
    let gen = 3_600;
    const clock = createFuelClock({ fuel: 10, at: 0 }, () => gen, 100);
    clock.set(2, 4_000);
    gen = 7_200;
    expect(clock.at(4_000)).toBe(2);
    // 7,200 an hour: 2 a second from 4 s on.
    expect(clock.at(6_000)).toBe(6);
  });

  test("set re-anchors: a Cook's cost taken at the click, then the generation from there", () => {
    const clock = createFuelClock({ fuel: 10, at: 0 }, () => 3_600, 100);
    clock.set(clock.at(4_000) - 12, 4_000);
    expect(clock.at(4_000)).toBe(2);
    expect(clock.at(6_000)).toBe(4);
  });

  test("set stays between 0 and the cap", () => {
    const clock = createFuelClock({ fuel: 0, at: 0 }, () => 3_600, 100);
    clock.set(250, 0);
    expect(clock.at(0)).toBe(100);
    clock.set(-0.5, 0);
    expect(clock.at(0)).toBe(0);
  });

  test("the wait for an amount: 0 when it is there, the rest at the generation, never for more than the cap or with no generation", () => {
    const clock = createFuelClock({ fuel: 10, at: 0 }, () => 3_600, 100);
    expect(clock.msUntil(10, 0)).toBe(0);
    expect(clock.msUntil(13, 0)).toBe(3_000);
    // The time already spent counts: 2 s in, 1 s is left.
    expect(clock.msUntil(13, 2_000)).toBe(1_000);
    expect(clock.msUntil(101, 0)).toBe(Infinity);
    const still = createFuelClock({ fuel: 10, at: 0 }, () => 0, 100);
    expect(still.msUntil(13, 0)).toBe(Infinity);
  });

  test("a new generation (the Board's Charcoal changed) counts from the look that sees it, not back over the time before", () => {
    let gen = 3_600;
    const clock = createFuelClock({ fuel: 0, at: 0 }, () => gen, 100);
    expect(clock.at(1_000)).toBe(1);
    gen = 7_200;
    // The second before this look was at the old generation.
    expect(clock.at(2_000)).toBe(2);
    expect(clock.at(3_000)).toBe(4);
    expect(clock.msUntil(10, 3_000)).toBe(3_000);
  });
});
