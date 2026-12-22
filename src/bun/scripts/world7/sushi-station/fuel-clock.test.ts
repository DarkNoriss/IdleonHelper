import { describe, expect, test } from "bun:test";
import {
  createFuelClock,
  fuelFloorAtMiss,
  MISS_FLOOR_SHARE,
  PACE_MIN_COOKS,
  paceAfterMiss,
} from "./fuel-clock";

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

describe("fuel clock pace (#293)", () => {
  test("a pace counts that share of the generation, and the waits are longer by it", () => {
    const clock = createFuelClock({ fuel: 0, at: 0 }, () => 3_600, 100, 0.5);
    expect(clock.pace()).toBe(0.5);
    expect(clock.at(4_000)).toBe(2);
    expect(clock.msUntil(4, 4_000)).toBe(4_000);
  });

  test("a new pace counts from its time on, the time before at the old one", () => {
    const clock = createFuelClock({ fuel: 0, at: 0 }, () => 3_600, 100);
    clock.setPace(0.5, 4_000);
    expect(clock.at(4_000)).toBe(4);
    expect(clock.at(8_000)).toBe(6);
  });

  test("generated is the generation before the pace, after the cap, and runs on through sets", () => {
    const clock = createFuelClock({ fuel: 0, at: 0 }, () => 3_600, 10, 0.5);
    clock.at(4_000);
    expect(clock.generated()).toBe(4);
    clock.set(0, 4_000);
    clock.at(8_000);
    expect(clock.generated()).toBe(8);
    expect(clock.cappedAt()).toBe(-Infinity);
    // 20 s at half pace would be 10 more fuel, but the cap stops it at 8
    // more: 16 of generation before the pace.
    expect(clock.at(28_000)).toBe(10);
    expect(clock.generated()).toBe(24);
    expect(clock.cappedAt()).toBe(24);
  });

  test("a set back at a Cook's click takes back the generation counted after it (ADR 0046): each second counts once", () => {
    const clock = createFuelClock({ fuel: 0, at: 0 }, () => 3_600, 100);
    const atClick = clock.at(4_000);
    // The Board read after the click counts on to 6 s.
    clock.at(6_000);
    clock.set(atClick - 3, 4_000);
    expect(clock.at(6_000)).toBe(3);
    expect(clock.generated()).toBe(6);
  });

  test("a clock that starts or is set at the cap stands at it from there", () => {
    expect(
      createFuelClock({ fuel: 10, at: 0 }, () => 3_600, 10).cappedAt()
    ).toBe(0);
    const clock = createFuelClock({ fuel: 0, at: 0 }, () => 3_600, 10);
    clock.at(2_000);
    clock.set(50, 2_000);
    expect(clock.cappedAt()).toBe(2);
  });

  test("a miss teaches the pace the span since the clock agreed with the screen proves", () => {
    // 40 Cooks of 10 counted at pace 1, the miss at 13 (the margin): the
    // game gave 3 fewer over the 400, so 99.25 %.
    expect(
      paceAfterMiss({ pace: 1, counted: 13, cost: 10, generated: 400 })
    ).toBeCloseTo(0.9925, 6);
    // From a learned pace the next miss corrects it further.
    expect(
      paceAfterMiss({ pace: 0.99, counted: 12, cost: 10, generated: 1_000 })
    ).toBeCloseTo(0.988, 6);
  });

  test("a miss teaches nothing over a span shorter than PACE_MIN_COOKS Cooks, or outside the pace's range", () => {
    expect(PACE_MIN_COOKS).toBe(10);
    expect(
      paceAfterMiss({ pace: 1, counted: 13, cost: 10, generated: 99 })
    ).toBeNull();
    // A Cook tier off the bar, not the drift: 4.66e9 counted for 2.50e9.
    expect(
      paceAfterMiss({
        pace: 1,
        counted: 4.66e9,
        cost: 2.5e9,
        generated: 2.5e10,
      })
    ).toBeNull();
    expect(
      paceAfterMiss({ pace: 1, counted: 13, cost: 0, generated: 400 })
    ).toBeNull();
  });

  test("the fuel a miss proves: most of the generation since the last Cook that showed sushi, under the cost; 0 with no such Cook", () => {
    expect(MISS_FLOOR_SHARE).toBe(0.95);
    expect(fuelFloorAtMiss(null, 10)).toBe(0);
    expect(fuelFloorAtMiss(4, 10)).toBeCloseTo(3.8, 9);
    expect(fuelFloorAtMiss(13, 10)).toBeCloseTo(9.5, 9);
    expect(fuelFloorAtMiss(-1, 10)).toBe(0);
  });
});
