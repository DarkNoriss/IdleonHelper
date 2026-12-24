import { describe, expect, it } from "bun:test";
import {
  boardFromSave,
  defaultContext,
  formatBoard,
  parseBoard,
  position,
  POSITIONS,
} from "./board";
import { comboMulti, cookCreation, drag, salt, slotMove } from "./rules";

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

  it("leaves the Board it was given as it was: a Merge with a chain, a Move and a Swap", () => {
    const board = parseBoard(FRAME_11);
    const kinds = [
      [position(2, 0), position(2, 2)],
      [position(2, 0), position(2, 6)],
      [position(2, 0), position(2, 1)],
    ].map(([from, to]) => drag(board, defaultContext(60), from!, to!).kind);

    expect(kinds).toEqual(["merge", "move", "swap"]);
    expect(board).toEqual(parseBoard(FRAME_11));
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

describe("the Combo multi", () => {
  it("matches the multis seen live and the term past 1500 (#207, #222)", () => {
    expect(comboMulti(46)).toBeCloseTo(4.15, 2);
    expect(comboMulti(198)).toBeCloseTo(5.89, 2);
    expect(comboMulti(449)).toBeCloseTo(7.25, 2);
    expect(comboMulti(4700)).toBeCloseTo(23.41, 2);
  });

  it("stops the power term at 10", () => {
    expect(comboMulti(2500)).toBeCloseTo(1 + 10 + 90_000 / 21_000, 9);
  });
});

/** A Board from a Save `Sushi[0]` excerpt of the 40 owned Slots. */
const fromSave = (owned: number[]) =>
  boardFromSave({
    tiers: [...owned, ...Array.from({ length: POSITIONS - 40 }, () => -1)],
    plates: Array.from({ length: POSITIONS }, (_, i) => (i < 40 ? 0 : -1)),
    fires: Array.from({ length: 15 }, () => 1),
  });

describe("Salt", () => {
  // The #222 Save excerpts (research/sushi-shakers-222, sushi-saves.json):
  // `Sushi[0]` before and after one Salt; 40 owned Slots; Tiers 1-63
  // discovered. The best Combo went from 449 to 692.
  const BEFORE = [
    23, 56, 29, 55, 8, 54, 33, 52, 1, 51, 31, 50, 0, 49, 62, 48, 25, 33, 32, 48,
    32, 46, 61, 45, 36, 44, 60, 24, 11, -1, 44, 39, 38, 37, 15, 11, 13, 8, 9,
    19,
  ];
  const AFTER = [
    24, 56, 30, 55, 9, 54, 34, 52, 2, 51, 32, 50, 1, 49, 62, 48, 26, 34, 33, 48,
    33, 46, 61, 46, 37, 45, 60, 25, 12, -1, 45, 40, 39, 38, 16, 12, 14, 9, 10,
    20,
  ];
  it("predicts the certain lifts on the Board and scores them as one Combo (#222 live Salt)", () => {
    const prediction = salt(fromSave(BEFORE), 63);

    expect(formatBoard(prediction.board)).toEqual(formatBoard(fromSave(AFTER)));
    const certain = prediction.lifts.filter((l) => l.chance === 1);
    expect(certain).toHaveLength(26);
    expect(certain.reduce((sum, l) => sum + l.to, 0)).toBe(692);
    expect(prediction.endsCombo).toBe(true);
  });

  it("halves the lift chance per Tier above the cut-off", () => {
    const prediction = salt(parseBoard(["46 47 48 50 64"]), 63);

    expect(prediction.lifts.map((l) => [l.from, l.chance])).toEqual([
      [46, 1],
      [47, 0.5],
      [48, 0.25],
      [50, 0.0625],
      [64, 0.5 ** 18],
    ]);
    expect(prediction.lifts.at(-1)!.to).toBe(64);
    expect(prediction.expectedComboScore).toBeCloseTo(
      47 + 0.5 * 48 + 0.25 * 49 + 0.0625 * 51 + 0.5 ** 18 * 64,
      9
    );
    expect(formatBoard(prediction.board)[0]).toBe(
      "47 47 48 50 64 # # # # # # # # # #"
    );
  });

  it("moves the cut-off down while fewer Tiers are discovered", () => {
    const prediction = salt(parseBoard(["13 14 . ?"]), 20);

    expect(prediction.lifts.map((l) => [l.from, l.chance])).toEqual([
      [13, 1],
      [14, 0.5],
    ]);
  });

  it("reports each lift as a Creation of its new Tier with its chance; a full Board of Tier 46 scores about the sum of Tier + 1 (#222)", () => {
    const prediction = salt(parseBoard(["46 46 47h"]), 63);

    expect(prediction.creations).toEqual([
      { tier: 47, position: 0, chance: 1 },
      { tier: 47, position: 1, chance: 1 },
      { tier: 48, position: 2, chance: 0.5 },
    ]);
    expect(prediction.expectedComboScore).toBe(47 + 47 + 24);
    expect(formatBoard(prediction.board)[0]).toBe(
      "47 47 47h # # # # # # # # # # # #"
    );
  });
});

describe("Slot moves in MOVE mode", () => {
  it("swaps an empty Slot with another empty Slot, Plates included", () => {
    const outcome = slotMove(parseBoard(["5 .h . 4"]), 1, 2);

    expect(outcome.kind).toBe("swap");
    expect(outcome.kind !== "refused" && formatBoard(outcome.board)[0]).toBe(
      "5 . .h 4 # # # # # # # # # # #"
    );
  });

  it("moves an empty Slot onto a locked position and locks its old position", () => {
    const outcome = slotMove(parseBoard(["5 .h 4"]), 1, position(0, 5));

    expect(outcome.kind).toBe("move");
    expect(outcome.kind !== "refused" && formatBoard(outcome.board)[0]).toBe(
      "5 # 4 # # .h # # # # # # # # #"
    );
  });

  it("never moves a Slot holding a sushi, Unreadable or not, nor a locked position", () => {
    const board = parseBoard(["5 . ? ."]);

    expect(slotMove(board, 0, 1).kind).toBe("refused");
    expect(slotMove(board, 2, 1).kind).toBe("refused");
    expect(slotMove(board, 1, 0).kind).toBe("refused");
    expect(slotMove(board, 5, 1).kind).toBe("refused");
    expect(slotMove(board, 1, 1).kind).toBe("refused");
  });
});

describe("Creations (ADR 0013)", () => {
  it("a Merge creates its target's new Tier and each Wind lift's, with their positions", () => {
    // Frame 10 -> 11: the 11 pair merges onto r1c14, lifting r2c0 (10) and r2c1 (8).
    const outcome = drag(
      parseBoard(FRAME_10),
      defaultContext(60),
      position(2, 6),
      position(1, 14)
    );
    if (outcome.kind !== "merge") {
      throw new Error(outcome.kind);
    }
    expect(outcome.creations).toEqual([
      { tier: 12, position: position(1, 14) },
      { tier: 11, position: position(2, 0) },
      { tier: 9, position: position(2, 1) },
    ]);
  });

  it("a Move or a Swap creates nothing", () => {
    const outcome = drag(parseBoard(["5 . 7"]), defaultContext(10), 0, 1);
    expect(outcome.kind === "move" && outcome.creations).toEqual([]);
    const swap = drag(parseBoard(["5 7"]), defaultContext(10), 0, 1);
    expect(swap.kind === "swap" && swap.creations).toEqual([]);
  });

  it("a Salt lift is a Creation with its chance", () => {
    const prediction = salt(parseBoard(["3 . 5"]), 30);
    expect(prediction.creations).toEqual([
      { tier: 4, position: 0, chance: 1 },
      { tier: 6, position: 2, chance: 1 },
    ]);
  });

  it("a Cook as read is one Creation of the Tier read", () => {
    expect(cookCreation(7, 37)).toEqual({ tier: 37, position: 7 });
  });
});
