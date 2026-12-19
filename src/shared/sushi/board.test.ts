import { describe, expect, it } from "bun:test";
import { boardDiff, contextFromSave, parseBoard } from "./board";

const upgrades = (levels: Record<number, number>): number[] =>
  Array.from({ length: 50 }, (_, id) => levels[id] ?? 0);

/** Discovery for Tiers 1..n made (`Sushi[5]`), the rest never made. */
const discovered = (n: number): number[] =>
  Array.from({ length: 100 }, (_, t) => (t < n ? 0 : -1));

describe("the context from the Save", () => {
  it("reads Heat of the East Wind (id 29), Combo Meter (id 39) and the highest Tier ever from the Save", () => {
    const ctx = contextFromSave({
      upgrades: upgrades({ 29: 1, 39: 1 }),
      discovery: discovered(61),
    });
    expect(ctx.windOwned).toBe(true);
    expect(ctx.comboMeterOwned).toBe(true);
    expect(ctx.highestTierEver).toBe(61);
    expect(ctx.windCap).toBe(25);
    expect(ctx.topTier).toBe(64);
  });

  it("neither owned at level 0; the highest Tier ever counts only consecutive Tiers from Tier 1", () => {
    const discovery = discovered(12);
    discovery[20] = 0;
    const ctx = contextFromSave({ upgrades: upgrades({}), discovery });
    expect(ctx.windOwned).toBe(false);
    expect(ctx.comboMeterOwned).toBe(false);
    expect(ctx.highestTierEver).toBe(12);
  });

  it("a higher Tier on the Board than the Save has made raises the highest Tier ever", () => {
    const ctx = contextFromSave(
      { upgrades: upgrades({}), discovery: discovered(10) },
      parseBoard(["13 4 ."])
    );
    expect(ctx.highestTierEver).toBe(13);
  });
});

describe("where a read Board differs from a Prediction", () => {
  it("lists each position whose sushi or lock differs, read first", () => {
    const predicted = parseBoard(["13 12 . 4 #"]);
    const read = parseBoard(["13 13 . ? 5"]);
    expect(boardDiff(read, predicted)).toEqual([
      { position: 1, read: 13, predicted: 12 },
      { position: 3, read: "unreadable", predicted: 4 },
      { position: 4, read: 5, predicted: "locked" },
    ]);
    expect(boardDiff(predicted, predicted)).toEqual([]);
  });
});
