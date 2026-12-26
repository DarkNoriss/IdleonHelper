import { describe, expect, it } from "bun:test";
import { amountShown, shownAmount, shownStep } from "./shown-amount";

describe("an amount as the game prints it", () => {
  it("is whole and rounded down under 1,000", () => {
    expect([0, 7.9, 173, 999.9].map(shownAmount)).toEqual([
      "0",
      "7",
      "173",
      "999",
    ]);
  });

  it("has three digits, rounded up, and its unit", () => {
    expect(
      [1000, 2101, 10_010, 240_001, 9_999_999, 59_800_000, 1e9].map(shownAmount)
    ).toEqual(["1K", "2.11K", "10.1K", "241K", "10M", "59.8M", "1B"]);
    expect([3.465e12, 1.2e15, 45e18].map(shownAmount)).toEqual([
      "3.47T",
      "1.2Q",
      "45QQ",
    ]);
  });

  it("can print 1,000 of a unit instead of 1 of the next", () => {
    expect(shownAmount(999_001)).toBe("1000K");
  });

  it("has an exponent from 1e21 on, one too low right at a power of ten", () => {
    expect([1.239e22, 1e21].map(shownAmount)).toEqual(["1.23e22", "10e20"]);
  });
});

describe("what a printed amount stands for", () => {
  it("can be over the true one by its last digit", () => {
    expect([42.5, 999, 1000, 2110, 12_400, 1e6].map(shownStep)).toEqual([
      0, 0, 10, 10, 100, 1e4,
    ]);
  });

  it("is at most a digit more than the true one", () => {
    expect(
      ["7", "2.11K", "10M", "3.47T", "1.2Q", "45QQ", "1.23e21"].map(amountShown)
    ).toEqual([7, 2110, 1e7, 3.47e12, 1.2e15, 45e18, 1.23e21]);
    for (const amount of [885, 1770, 12_404, 999_950, 7e8]) {
      expect(amountShown(shownAmount(amount))).toBeGreaterThanOrEqual(amount);
    }
  });
});
