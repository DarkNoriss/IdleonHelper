import { describe, expect, test } from "bun:test";
import { backOffWait, createBackOffState } from "./back-off";

const LIMITS = { firstMinutes: 5, maxMinutes: 60 };

describe("the doubling wait", () => {
  test("starts at the first wait and doubles up to the longest", () => {
    const state = createBackOffState();
    const waits = Array.from({ length: 6 }, () => backOffWait(state, LIMITS));
    expect(waits).toEqual([5, 10, 20, 40, 60, 60]);
  });

  test("one Script's wait leaves another's as it was", () => {
    const one = createBackOffState();
    const other = createBackOffState();
    backOffWait(one, LIMITS);
    backOffWait(one, LIMITS);
    expect(other.waitMinutes).toBeNull();
    expect(backOffWait(other, { firstMinutes: 1, maxMinutes: 10 })).toBe(1);
    expect(one.waitMinutes).toBe(10);
  });
});
