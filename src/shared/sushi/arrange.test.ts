import { describe, expect, it } from "bun:test";
import { arrangementSteps, arrangementText, pickArrangement } from "./arrange";
import { type Board, defaultContext, formatBoard, parseBoard } from "./board";
import { progressObjective } from "./planner";
import { drag } from "./rules";
import { planPark } from "./sort";

const ctx = defaultContext(40);

/** The Board an Arrangement's Swaps leave. */
const arranged = (board: Board, kind: "descending" | "sawtooth"): string[] =>
  formatBoard(arrangementSteps(board, ctx, kind).at(-1)?.prediction ?? board);

/** The Tiers on a formatted Board, sorted. */
const tiers = (rows: string[]) =>
  rows
    .join(" ")
    .split(" ")
    .filter((t) => /^\d+$/.test(t))
    .sort();

const objective = () => progressObjective();

describe("arrangementSteps", () => {
  it("descending: every sushi sorted by Tier along the Wind's path, wrapping from column 14 into the next row's column 0", () => {
    const board = parseBoard([
      "1 2 3 4 5 6 7 8 9 10 11 12 13 14 15",
      "16 17 18 19 20 # # # # # # # # # #",
    ]);
    expect(arranged(board, "descending")).toEqual([
      "20 19 18 17 16 15 14 13 12 11 10 9 8 7 6",
      "5 4 3 2 1 # # # # # # # # # #",
    ]);
  });

  it("sawtooth: strictly descending runs, each taking one sushi of every Tier left, highest run first", () => {
    const board = parseBoard([
      "30 31 30 32 31 30 33 30 32 31 30 31 30 32 33",
      "30 31 # # # # # # # # # # # # #",
    ]);
    // 7 T30, 5 T31, 3 T32, 2 T33.
    expect(arranged(board, "sawtooth")).toEqual([
      "33 32 31 30 33 32 31 30 32 31 30 31 30 31 30",
      "30 30 # # # # # # # # # # # # #",
    ]);
  });

  it("leaves Unreadable Slots and locked positions alone and plans only Swaps on a full Board, never a Merge", () => {
    const board = parseBoard([
      "30 31 30 ? 31 30 # 30 32 31 30 31 30 32 33",
      "30 31 30 31 #",
    ]);
    for (const kind of ["descending", "sawtooth"] as const) {
      const steps = arrangementSteps(board, ctx, kind);
      expect(steps.length).toBeGreaterThan(0);
      expect(steps.every((s) => s.kind === "swap")).toBe(true);
      expect(steps.some((s) => [3, 6, 19].includes(s.from))).toBe(false);
      expect(steps.some((s) => [3, 6, 19].includes(s.to))).toBe(false);
      const after = formatBoard(steps.at(-1)!.prediction);
      expect(after[0]!.split(" ")[3]).toBe("?");
      expect(after[0]!.split(" ")[6]).toBe("#");
      // Same sushi, only moved: a Merge would change the count of a Tier.
      expect(tiers(after)).toEqual(tiers(formatBoard(board)));
    }
    expect(
      formatBoard(arrangementSteps(board, ctx, "descending").at(-1)!.prediction)
    ).toEqual([
      // 1 T33, 2 T32, 6 T31, 8 T30, over the 17 readable Slots.
      "33 32 32 ? 31 31 # 31 31 31 31 30 30 30 30",
      "30 30 30 30 # # # # # # # # # # #",
    ]);
  });
});

describe("pickArrangement", () => {
  const budget = { depth: 8, width: 16 };

  it("picks the Arrangement whose forecast Burst gains the most", () => {
    // As it is, the pair of T30 sits at the end of the row: its Merge has
    // nothing to its right to lift. Descending puts the pair first and the
    // lower sushi after it, in the Wind's path.
    const board = parseBoard(["27 28 29 30 30 # # # # # # # # # #"]);
    const pick = pickArrangement(board, ctx, objective, budget);
    expect(pick.picked.kind).toBe("descending");
    expect(pick.asItIs.forecast.board).not.toEqual(pick.picked.forecast.board);
    expect(formatBoard(pick.picked.steps.at(-1)!.prediction)).toEqual([
      "30 30 29 28 27 # # # # # # # # # #",
    ]);
    // Each lift of Tier T adds 2^(T-1). Descending lifts 29, 28 and 27; as
    // it is, the planner's own Swap within 3 Slots reaches 29 and 28 only.
    expect(pick.picked.progressGained).toBe(2 ** 28 + 2 ** 27 + 2 ** 26);
    expect(pick.asItIs.progressGained).toBe(2 ** 28 + 2 ** 27);
  });

  it("says the Arrangement picked, its forecast against as it is, and its Swaps", () => {
    const board = parseBoard(["27 28 29 30 30 # # # # # # # # # #"]);
    const pick = pickArrangement(board, ctx, objective, budget);
    // 2^28 + 2^27 + 2^26 = 4.70e+8; 2^28 + 2^27 = 4.03e+8.
    expect(arrangementText(pick, false)).toBe(
      "descending: forecast Burst +4.70e+8 Progress, 1 Merge, against +4.03e+8 Progress, 1 Merge as it is; 2 Swaps"
    );
    expect(arrangementText(pick, true)).toMatch(
      /^descending: forecast Burst \+4\.70e\+8 Progress, 1 Merge, Combo \d+, against \+4\.03e\+8 Progress, 1 Merge, Combo \d+ as it is; 2 Swaps$/
    );
    const flat = pickArrangement(
      parseBoard(["1 2 3 4 5 # # # # # # # # # #"]),
      ctx,
      objective,
      budget
    );
    expect(arrangementText(flat, false)).toBe(
      "as it is: forecast Burst +0 Progress, 0 Merges; no Arrangement forecasts better"
    );
  });

  it("carries the picked Arrangement's Slot order: the sort towards it from a Board a Swap was dropped on ends on the same Arrangement (ADR 0021)", () => {
    const board = parseBoard(["27 28 29 30 30 # # # # # # # # # #"]);
    const pick = pickArrangement(board, ctx, objective, budget);
    const want = pick.picked.steps.at(-1)!.prediction;
    expect(planPark(board, ctx, pick.picked.order)).toEqual([
      ...pick.picked.steps,
    ]);
    // The first Swap was dropped and the second taken: the sort planned
    // again from the Board as read still ends on the Arrangement.
    const second = pick.picked.steps[1]!;
    const dropped = drag(board, ctx, second.from, second.to);
    if (dropped.kind !== "swap") {
      throw new Error("the second Swap must be a Swap on the Board as it is");
    }
    const redo = planPark(dropped.board, ctx, pick.picked.order);
    expect(redo.length).toBeGreaterThan(0);
    expect(redo.at(-1)!.prediction.positions).toEqual(want.positions);
    expect(pick.asItIs.order).toEqual([]);
  });

  it("keeps the Board as it is on a tie, the fewest drags", () => {
    // No pair: no Burst on any Arrangement, so every forecast is the same.
    const board = parseBoard(["1 2 3 4 5 # # # # # # # # # #"]);
    const pick = pickArrangement(board, ctx, objective, budget);
    expect(pick.picked.kind).toBe("as it is");
    expect(pick.picked.steps).toEqual([]);
    expect(pick.candidates.map((c) => c.kind)).toEqual([
      "as it is",
      "descending",
      "sawtooth",
    ]);
  });
});
