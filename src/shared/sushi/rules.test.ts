import { describe, expect, it } from "bun:test";
import { defaultContext, formatBoard, parseBoard, position } from "./board";
import { drag } from "./rules";

// Boards transcribed from the #207 Frames (docs/research/sushi-live-drag-207/rules
// on research/sushi-live-drag-207). The account owns rows 0-1 and r2c0-c9.

/** Frame 10: highest Tier 60, Wind owned. */
const FRAME_10 = [
  "60 57 60 56 60 55 60 53 60 52 60 51 60 50 60",
  "49 60 48 60 47 60 46 60 45 60 44 60 43 42 11",
  "10 8 11 11 37 10 11 36 35 42",
];

const R0_60 = "60 57 60 56 60 55 60 53 60 52 60 51 60 50 60";
const R1_12 = "49 60 48 60 47 60 46 60 45 60 44 60 43 42 12";

/** Frame 11, after the wrap: highest Tier still 60. */
const FRAME_11 = [R0_60, R1_12, "11 9 11 11 37 10 . 36 35 42"];

/** Frame 13: two Tier 61 made, highest Tier 61. */
const FRAME_13 = [
  ". 57 61 56 . 55 61 53 60 52 60 51 60 50 60",
  R1_12,
  "11 9 11 11 37 10 . 36 35 42",
];

/** Frame 15: a falling staircase in row 2. */
const FRAME_15 = [FRAME_13[0]!, R1_12, "42 37 36 35 12 11 10 9 . ."];

const rowsAfter = (outcome: ReturnType<typeof drag>): string[] => {
  if (outcome.kind === "refused") {
    throw new Error(`refused: ${outcome.reason}`);
  }
  return formatBoard(outcome.board);
};

describe("drag with Heat of the East Wind", () => {
  it("wraps the Wind chain from column 14 to the next row (Frame 10 -> 11)", () => {
    const outcome = drag(
      parseBoard(FRAME_10),
      defaultContext(60),
      position(2, 6),
      position(1, 14)
    );

    expect(rowsAfter(outcome)).toEqual([
      "60 57 60 56 60 55 60 53 60 52 60 51 60 50 60",
      "49 60 48 60 47 60 46 60 45 60 44 60 43 42 12",
      "11 9 11 11 37 10 . 36 35 42 # # # # #",
    ]);
  });

  it("starts no chain when the pair is above the Tier limit (Frame 11 -> 12)", () => {
    const outcome = drag(
      parseBoard(FRAME_11),
      defaultContext(60),
      position(0, 0),
      position(0, 2)
    );

    expect(outcome.kind).toBe("merge");
    expect(rowsAfter(outcome)[0]).toBe(
      ". 57 61 56 60 55 60 53 60 52 60 51 60 50 60"
    );
  });

  it("checks the Tier limit on the pair, not on the sushi to the right (Frame 12 -> 13)", () => {
    const frame12 = [
      ". 57 61 56 60 55 60 53 60 52 60 51 60 50 60",
      ...FRAME_11.slice(1),
    ];

    const outcome = drag(
      parseBoard(frame12),
      defaultContext(61),
      position(0, 4),
      position(0, 6)
    );

    expect(rowsAfter(outcome)[0]).toBe(FRAME_13[0]);
  });

  it("never lifts the sushi left of the target, and the emptied source stops the chain (Frame 13 -> 14)", () => {
    const outcome = drag(
      parseBoard(FRAME_13),
      defaultContext(61),
      position(2, 3),
      position(2, 2)
    );

    expect(rowsAfter(outcome)[2]).toBe("11 9 12 . 37 10 . 36 35 42 # # # # #");
  });

  it("lifts a chain of 7 down a falling staircase (Frame 15 -> 16)", () => {
    const outcome = drag(
      parseBoard(FRAME_15),
      defaultContext(61),
      position(1, 13),
      position(2, 0)
    );

    expect(rowsAfter(outcome).slice(1)).toEqual([
      "49 60 48 60 47 60 46 60 45 60 44 60 43 . 12",
      "43 38 37 36 13 12 11 10 . . # # # # #",
    ]);
    expect(outcome.kind === "merge" && outcome.lifts.length).toBe(7);
  });

  it("scores the merged Tier plus every lifted sushi's new Tier (Frame 25 -> 26)", () => {
    const frame25 = [
      "10 57 61 56 8 55 61 53 60 52 60 51 60 50 60",
      "49 60 48 60 47 60 46 60 45 60 44 60 43 . 12",
      "43 38 37 36 13 12 11 10 9 .",
    ];

    const outcome = drag(
      parseBoard(frame25),
      defaultContext(61),
      position(1, 14),
      position(2, 5)
    );

    expect(rowsAfter(outcome)[2]).toBe(
      "43 38 37 36 13 13 12 11 10 . # # # # #"
    );
    expect(outcome.kind === "merge" && outcome.comboScore).toBe(46);
  });

  it("compares later steps with the neighbour before its lift, so an equal next stops (Frame 29 -> 30)", () => {
    const frame29 = [
      "9 57 61 56 8 55 61 53 60 52 60 51 60 50 60",
      "49 60 48 60 47 60 46 60 45 60 44 60 9 9 9",
      "44 39 38 37 15 9 13 8 9 9",
    ];

    const outcome = drag(
      parseBoard(frame29),
      defaultContext(61),
      position(0, 0),
      position(1, 12)
    );

    expect(rowsAfter(outcome)[1]).toBe(
      "49 60 48 60 47 60 46 60 45 60 44 60 10 10 9"
    );
  });

  it("stops at the first sushi not lower and never skips past it (Frame 30 -> 31)", () => {
    const frame30 = [
      ". 57 61 56 8 55 61 53 60 52 60 51 60 50 60",
      "49 60 48 60 47 60 46 60 45 60 44 60 10 10 9",
      "44 39 38 37 15 9 13 8 9 9",
    ];

    const outcome = drag(
      parseBoard(frame30),
      defaultContext(61),
      position(2, 9),
      position(2, 5)
    );

    expect(rowsAfter(outcome)[2]).toBe("44 39 38 37 15 10 13 8 9 . # # # # #");
  });

  it("lifts nothing without Heat of the East Wind", () => {
    const outcome = drag(
      parseBoard(FRAME_15),
      defaultContext(61, { wind: false }),
      position(1, 13),
      position(2, 0)
    );

    expect(rowsAfter(outcome)[2]).toBe("43 37 36 35 12 11 10 9 . . # # # # #");
  });

  it("stops the chain at a locked position, an Unreadable sushi and the Wind cap", () => {
    const context = defaultContext(61);
    const locked = drag(
      parseBoard(["5 5 4 # 3"]),
      context,
      position(0, 0),
      position(0, 1)
    );
    const unreadable = drag(
      parseBoard(["5 5 4 ? 3"]),
      context,
      position(0, 0),
      position(0, 1)
    );
    const capped = drag(
      parseBoard(["5 5 4 3 2 1"]),
      { ...context, windCap: 2 },
      position(0, 0),
      position(0, 1)
    );

    expect(rowsAfter(locked)[0]).toBe(". 6 5 # 3 # # # # # # # # # #");
    expect(rowsAfter(unreadable)[0]).toBe(". 6 5 ? 3 # # # # # # # # # #");
    expect(rowsAfter(capped)[0]).toBe(". 6 5 4 2 1 # # # # # # # # #");
  });
});

describe("drag without a Merge", () => {
  /** Frame 28a: a 9 at r1c13 and empty Slots in row 2. */
  const FRAME_28A = [
    "12 57 61 56 8 55 61 53 60 52 60 51 60 50 60",
    "49 60 48 60 47 60 46 60 45 60 44 60 43 9 .",
    "43 38 37 36 14 . 12 . . .",
  ];

  it("moves a sushi onto an empty Slot, lifting nothing and keeping the Combo (Frame 28a -> 28b)", () => {
    const outcome = drag(
      parseBoard(FRAME_28A),
      defaultContext(61),
      position(1, 13),
      position(2, 9)
    );

    expect(outcome.kind).toBe("move");
    expect(rowsAfter(outcome).slice(1)).toEqual([
      "49 60 48 60 47 60 46 60 45 60 44 60 43 . .",
      "43 38 37 36 14 . 12 . . 9 # # # # #",
    ]);
    expect(outcome.kind !== "refused" && outcome.endsCombo).toBe(false);
  });

  it("swaps two sushi of different Tiers, lifting nothing", () => {
    const outcome = drag(
      parseBoard(FRAME_28A),
      defaultContext(61),
      position(2, 6),
      position(2, 4)
    );

    expect(outcome.kind).toBe("swap");
    expect(rowsAfter(outcome)[2]).toBe("43 38 37 36 12 . 14 . . . # # # # #");
    expect(outcome.kind !== "refused" && outcome.comboScore).toBe(0);
  });

  it("refuses a drag from an empty Slot, onto a locked position or touching an Unreadable Slot", () => {
    const board = parseBoard(["5 . ? 5"]);
    const context = defaultContext(10);

    expect(drag(board, context, 1, 0).kind).toBe("refused");
    expect(drag(board, context, 0, 4).kind).toBe("refused");
    expect(drag(board, context, 0, 2).kind).toBe("refused");
    expect(drag(board, context, 2, 0).kind).toBe("refused");
    expect(drag(board, context, 0, 0).kind).toBe("refused");
  });
});

describe("the Top Tier", () => {
  it("merges 64 + 64 into one 64 that scores 64 and starts no chain (#223)", () => {
    const outcome = drag(
      parseBoard(["64 64 10 9"]),
      defaultContext(64),
      position(0, 0),
      position(0, 1)
    );

    expect(rowsAfter(outcome)[0]).toBe(". 64 10 9 # # # # # # # # # # #");
    expect(outcome.kind === "merge" && outcome.comboScore).toBe(64);
  });

  it("raises the highest Tier ever when a Merge makes a new Tier", () => {
    const outcome = drag(
      parseBoard(["60 60"]),
      defaultContext(60),
      position(0, 0),
      position(0, 1)
    );

    expect(outcome.kind === "merge" && outcome.context.highestTierEver).toBe(
      61
    );
  });
});
