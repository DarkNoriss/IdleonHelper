import { describe, expect, it } from "bun:test";
import { constructionCogs } from "./rules";
import { GEM_SHOP, sampleConstruction } from "./testing/sample";
import { agreesWith, boardTotals, printedNumber } from "./totals";

const near = (text: string) => {
  const { from, to } = printedNumber(text)!;
  return [from, to].map((n) => Number(n.toPrecision(6)));
};

describe("a number as the game prints it", () => {
  it("is rounded up with a unit, by its size", () => {
    expect(near("1.04QQ")).toEqual([1.03e18, 1.04e18]);
    expect(near("15.9Q")).toEqual([1.58e16, 1.59e16]);
    expect(near("283K")).toEqual([282_000, 283_000]);
    // The game drops the zeros at the end.
    expect(near("1.1M")).toEqual([1_090_000, 1_100_000]);
  });

  it("is rounded down without one, or with a power", () => {
    expect(near("812")).toEqual([812, 813]);
    expect(near("1.09e21")).toEqual([1.09e21, 1.1e21]);
  });

  it("is nothing when a sign did not read", () => {
    for (const text of ["", "1.04Q?", "?.04QQ", "1.0.4K", "1.5", "K"]) {
      expect(printedNumber(text)).toBeNull();
    }
  });

  it("agrees within 1% of what it can stand for", () => {
    const printed = printedNumber("1.04QQ")!;
    expect(agreesWith(1.0377e18, printed)).toBe(true);
    expect(agreesWith(1.021e18, printed)).toBe(true);
    expect(agreesWith(1.018e18, printed)).toBe(false);
    expect(agreesWith(1.052e18, printed)).toBe(false);
  });
});

describe("the totals of a layout", () => {
  it("are those on the Frames of the day of the Sample Save", () => {
    const save = sampleConstruction(GEM_SHOP);
    const account = constructionCogs(save);
    const totals = boardTotals(save, account, account.layout);
    if ("unknown" in totals) {
      throw new Error(totals.unknown);
    }
    expect(agreesWith(totals.buildRate, printedNumber("1.04QQ")!)).toBe(true);
    expect(agreesWith(totals.playerExp, printedNumber("1.12M")!)).toBe(true);
    expect(agreesWith(totals.flaggyRate, printedNumber("15.9Q")!)).toBe(true);
  });

  it("cannot be told without the gem shop", () => {
    const save = sampleConstruction();
    const account = constructionCogs(save);
    expect(boardTotals(save, account, account.layout)).toEqual({
      unknown: "the gem shop's part of the Flaggy rate",
    });
  });
});
