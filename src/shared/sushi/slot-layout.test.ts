import { describe, expect, test } from "bun:test";
import { type Board, COLUMNS, formatBoard, parseBoard } from "./board";
import { FIRE, type StationModel } from "./optimizer";
import { slotMove } from "./rules";
import { hotColumnsOf, layoutFires, planSlotLayout } from "./slot-layout";

/** Replays a plan on the simulator: every clear a Move onto an empty Slot, every Slot move legal. */
const replay = (board: Board, plan: ReturnType<typeof planSlotLayout>) => {
  let b = board;
  for (const c of plan.clears) {
    const from = b.positions[c.from]!;
    const to = b.positions[c.to]!;
    expect(from.kind === "slot" && typeof from.sushi === "number").toBe(true);
    expect(to.kind === "slot" && to.sushi === null).toBe(true);
    expect(formatBoard(c.prediction)).not.toEqual(formatBoard(b));
    b = c.prediction;
  }
  for (const m of plan.slotMoves) {
    const outcome = slotMove(b, m.from, m.to);
    expect(outcome.kind).toBe(m.kind);
    if (outcome.kind === "refused") {
      throw new Error(outcome.reason);
    }
    expect(formatBoard(outcome.board)).toEqual(formatBoard(m.prediction));
    b = outcome.board;
  }
  expect(formatBoard(plan.board)).toEqual(formatBoard(b));
  return b;
};

const row = (...tokens: string[]) => tokens.join(" ");
const full = (token: string) =>
  row(...Array.from({ length: COLUMNS }, () => token));

describe("contiguous Slots", () => {
  test("a layout already contiguous with no Hot column: nothing moves", () => {
    const board = parseBoard([full("5"), row(". .h 3")]);
    const plan = planSlotLayout(board, []);
    expect(plan.slotMoves).toEqual([]);
    expect(plan.clears).toEqual([]);
    expect(plan.deferred).toEqual([]);
  });

  test("an empty Slot past the block moves into the gap, one Slot move", () => {
    // 4 owned: positions 0, 1, 3 and r1c0; the block is 0..3, so r1c0 goes to r0c2.
    const board = parseBoard([row("5", ".", "#", "4"), row(".")]);
    const plan = planSlotLayout(board, []);
    expect(plan.slotMoves.map((m) => [m.kind, m.from, m.to])).toEqual([
      ["move", 15, 2],
    ]);
    expect(formatBoard(replay(board, plan))).toEqual(
      formatBoard(parseBoard(["5 . . 4"]))
    );
    expect(plan.slotMoves[0]!.reason).toBe(
      "Slot r1c0 -> r0c2: owned Slots must be one row-major block, r0c2 is a gap in the first 4"
    );
  });

  test("a sushi on the Slot to move is first Moved onto an empty Slot that stays", () => {
    const board = parseBoard([row("5", ".", "#", "."), row("7")]);
    const plan = planSlotLayout(board, []);
    expect(plan.clears.map((c) => [c.from, c.to])).toEqual([[15, 1]]);
    expect(plan.slotMoves.map((m) => [m.from, m.to])).toEqual([[15, 2]]);
    expect(formatBoard(replay(board, plan))).toEqual(
      formatBoard(parseBoard(["5 7 . ."]))
    );
  });

  test("too few empty Slots: what fits is made, the rest deferred with the reason, never a Merge", () => {
    // Two Slots past the block, both holding sushi, one empty Slot to clear onto.
    const board = parseBoard([row("5", "5", ".", "#", "#"), row("7", "8")]);
    const plan = planSlotLayout(board, []);
    expect(plan.slotMoves).toHaveLength(1);
    expect(plan.deferred).toEqual([
      "Slot r1c1 -> r0c4 deferred: its sushi has no empty Slot to go to",
    ]);
    replay(board, plan);
  });

  test("an Unreadable sushi on a Slot to move: deferred, never dragged", () => {
    const board = parseBoard([row("5", ".", "#"), row("?")]);
    const plan = planSlotLayout(board, []);
    expect(plan.slotMoves).toEqual([]);
    expect(plan.clears).toEqual([]);
    expect(plan.deferred).toEqual([
      "Slot r1c0 -> r0c2 deferred: it holds an Unreadable sushi",
    ]);
  });
});

/** A full first row: the given tokens, then empty regular Slots. */
const first = (...tokens: string[]) =>
  row(...tokens, ...Array.from({ length: COLUMNS - tokens.length }, () => "."));

describe("Hot Plates in the Hot columns", () => {
  test("a Hot Plate outside column 1 swaps with a regular one inside it, the fewest moves", () => {
    const board = parseBoard([first(".", ".", ".h"), row("4h")]);
    const plan = planSlotLayout(board, [0]);
    // Column 1 holds r0c0 and r1c0 (Hot already); r0c2's Hot Plate swaps with r0c0.
    expect(plan.slotMoves.map((m) => [m.kind, m.from, m.to])).toEqual([
      ["swap", 2, 0],
    ]);
    expect(plan.slotMoves[0]!.reason).toBe(
      "Hot Plate r0c2 -> r0c0: the Hot columns (1) need 2 Hot Plates, have 1"
    );
    expect(formatBoard(replay(board, plan))).toEqual([
      first(".h", ".", "."),
      row("4h", ...Array.from({ length: COLUMNS - 1 }, () => "#")),
    ]);
  });

  test("more Hot Plates than fit: only as many as fit move, the rest stay", () => {
    const board = parseBoard([row(".", ".h", ".h", ".h")]);
    const plan = planSlotLayout(board, [0]);
    expect(plan.slotMoves).toHaveLength(1);
    replay(board, plan);
  });

  test("a Hot Slot past the block moves into a gap in a Hot column instead of a swap", () => {
    const board = parseBoard([row("#", ".", "."), row(".h")]);
    const plan = planSlotLayout(board, [0]);
    expect(plan.slotMoves.map((m) => [m.kind, m.from, m.to])).toEqual([
      ["move", 15, 0],
    ]);
    replay(board, plan);
  });

  test("Hot swaps use empty Slots before occupied ones", () => {
    const board = parseBoard([first("3", ".", "5h", ".h"), row(".", ".")]);
    const plan = planSlotLayout(board, [0]);
    // The empty pair (r0c3 Hot, r1c0 regular) first; then 5h and the 3 are cleared and swapped.
    expect(plan.slotMoves.map((m) => [m.from, m.to])).toEqual([
      [3, 15],
      [2, 0],
    ]);
    expect(plan.clears.map((c) => c.from).sort()).toEqual([0, 2]);
    replay(board, plan);
  });

  test("no Hot column (every Fire alike): only contiguity counts", () => {
    const board = parseBoard([row(".", ".", ".h")]);
    expect(planSlotLayout(board, []).slotMoves).toEqual([]);
  });
});

const model: StationModel = {
  maxCookTier: 1,
  fuelCap: 100,
  fuelGenBase: 50,
  slotEffectBase: 1,
  fireEffectBase: 1,
  firesOwned: [FIRE.charcoal, FIRE.barium],
};
const fuel = { kind: "fuel", etaHours: 1 } as const;

describe("Hot columns", () => {
  const board = parseBoard([first("40", ".", ".h"), row("40h", "3")]);

  test("by the Fires: the green columns while some column holding a Slot is not green", () => {
    const fires = Array.from({ length: COLUMNS }, (_, c) => (c === 0 ? 1 : 0));
    expect(hotColumnsOf(board, fires)).toEqual([0]);
  });

  test("every Fire green, or none: no Hot column", () => {
    expect(hotColumnsOf(board, Array(COLUMNS).fill(1))).toEqual([]);
    expect(hotColumnsOf(board, Array(COLUMNS).fill(0))).toEqual([]);
  });

  test("with Let Auto set Fires: k = 1, the Hot Plates go to column 1 and it is the green one", () => {
    const lit = { ...board, fires: Array(COLUMNS).fill(FIRE.barium) };
    const result = layoutFires(lit, model, fuel);
    expect(result.fires.green.columns).toEqual([0]);
    expect(result.hotColumns).toEqual([0]);
    expect(result.layout.slotMoves.map((m) => [m.from, m.to])).toEqual([
      [2, 0],
    ]);
    expect(result.layout.clears.map((c) => c.from)).toEqual([0]);
  });
});
