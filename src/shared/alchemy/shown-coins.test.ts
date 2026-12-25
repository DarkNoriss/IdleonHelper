import { describe, expect, it } from "bun:test";
import { shownCoins } from "./shown-coins";

describe("coins as the game shows them", () => {
  it("are pairs of digits, the highest first", () => {
    expect(shownCoins(0)).toEqual({ highest: 0, counts: [0] });
    expect(shownCoins(7)).toEqual({ highest: 0, counts: [7] });
    expect(shownCoins(12_305)).toEqual({ highest: 2, counts: [1, 23, 5] });
    expect(shownCoins(9_876_543_210)).toEqual({
      highest: 4,
      counts: [98, 76, 54, 32, 10],
    });
  });

  it("leave out the lowest ones above five", () => {
    expect(shownCoins(987_654_321_012)).toEqual({
      highest: 5,
      counts: [98, 76, 54, 32, 10],
    });
    expect(shownCoins(12_345_678_901)).toEqual({
      highest: 5,
      counts: [1, 23, 45, 67, 89],
    });
  });

  it("do not show what is less than one coin", () => {
    expect(shownCoins(150.9)).toEqual({ highest: 1, counts: [1, 50] });
  });
});
