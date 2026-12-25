import { describe, expect, it } from "bun:test";
import { timesText, typedNumber } from "./words";

describe("a number the player typed", () => {
  it("is taken only when it is plain digits", () => {
    expect(typedNumber("500")).toBe(500);
    expect(typedNumber(" 500 ")).toBe(500);
    // Not 25 and not 15: a wrong number is worse than none.
    for (const text of ["", " ", "-25", "1.5", "1,5", "1e3", "abc", "5x"]) {
      expect(typedNumber(text)).toBeNull();
    }
  });
});

describe("how much a value grows", () => {
  it("never reads as no growth", () => {
    expect(timesText(1.25)).toBe("x1.25");
    expect(timesText(1.0003)).toBe("x1.0003");
    expect(timesText(1.000_01)).toBe("under x1.0001");
    expect(timesText(1)).toBe("x1");
  });
});
