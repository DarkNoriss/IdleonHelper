// The Consolidation (#275, ADR 0019): after a held Burst, the Cook Script Merges every
// pair of Stranded sushi (above the Tier limit, below the Top Tier), lowest
// Tier first, until no Tier above the limit has two sushi.

import { describe, expect, it } from "bun:test";
import { defaultContext, formatBoard, parseBoard } from "./board";
import { consolidation } from "./consolidation";

const drags = (c: ReturnType<typeof consolidation>) =>
  c.steps.map((s) => [s.from, s.to]);

describe("consolidation", () => {
  it("Merges only pairs above the Tier limit, lowest Tier first, the right one onto the left one", () => {
    // Highest Tier ever 20: the limit is 14, so the 14s stay.
    const c = consolidation(
      parseBoard(["15 15 14 14 16 16 . ."]),
      defaultContext(20)
    );

    // The 15s make a 16 at 0; its pair is then the 16 at 4 (the two leftmost).
    expect(drags(c)).toEqual([
      [1, 0],
      [4, 0],
    ]);
    expect(c.steps.every((s) => s.kind === "merge")).toBe(true);
    expect(formatBoard(c.steps.at(-1)!.prediction)).toEqual([
      "17 . 14 14 . 16 . . # # # # # # #",
    ]);
    expect(c).toMatchObject({ freed: 2, limitBefore: 14, limitAfter: 14 });
  });

  it("a Merge that makes a new highest Tier raises the limit, and the next pick follows it", () => {
    // Highest 20, limit 14: the 15s are Stranded. The 19s make a 20, the 20s
    // a 21 (a new highest, limit 15): the 15s are no longer above the limit.
    const c = consolidation(
      parseBoard(["19 19 20 . 15 15"]),
      defaultContext(20)
    );

    expect(drags(c)).toEqual([
      [5, 4],
      [1, 0],
      [2, 0],
    ]);
    expect(c).toMatchObject({ freed: 3, limitBefore: 14, limitAfter: 15 });
    expect(c.steps.at(-1)!.context.highestTierEver).toBe(21);
  });

  it("searches again after each Merge: each Merge's sushi pairs with the next Tier up", () => {
    // Highest 20, limit 14: the 15s make a 16, which pairs with the 16 at 2,
    // and so on up to a 21, a new highest (limit 15).
    const c = consolidation(
      parseBoard(["15 15 16 17 18 19 20"]),
      defaultContext(20)
    );

    expect(drags(c)).toEqual([
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
      [5, 0],
      [6, 0],
    ]);
    expect(formatBoard(c.steps.at(-1)!.prediction)).toEqual([
      "21 . . . . . . # # # # # # # #",
    ]);
    expect(c.limitAfter).toBe(15);
  });

  it("never Merges a Top Tier (64) pair; a Tier 63 pair yes", () => {
    const c = consolidation(
      parseBoard(["64 64 63 63 . ."]),
      defaultContext(64)
    );

    expect(drags(c)).toEqual([[3, 2]]);
    expect(formatBoard(c.steps.at(-1)!.prediction)).toEqual([
      "64 64 64 . . . # # # # # # # # #",
    ]);
  });

  it("leaves Unreadable Slots and locked positions alone", () => {
    const c = consolidation(
      parseBoard(["16 ? # ? 16 . 17"]),
      defaultContext(20)
    );

    // The 16s Merge across the Unreadable Slots and the locked position; the
    // 17 made then pairs with the 17 at 6.
    expect(drags(c)).toEqual([
      [4, 0],
      [6, 0],
    ]);
    expect(formatBoard(c.steps.at(-1)!.prediction)).toEqual([
      "18 ? # ? . . . # # # # # # # #",
    ]);
  });

  it("nothing Stranded in pairs: no Merge", () => {
    const c = consolidation(
      parseBoard(["15 16 17 . 14 14 ? ?"]),
      defaultContext(20)
    );

    expect(c).toEqual({
      steps: [],
      freed: 0,
      limitBefore: 14,
      limitAfter: 14,
    });
  });
});
