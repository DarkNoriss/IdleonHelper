import { describe, expect, it } from "bun:test";
import { shownAmount } from "./shown-amount";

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
