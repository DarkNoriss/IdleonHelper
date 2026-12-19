import { describe, expect, it } from "bun:test";
import { type Board, defaultContext, formatBoard, parseBoard } from "./board";
import { FIRE, parkedLayout } from "./optimizer";
import { drag } from "./rules";
import { planPark, sortDrag } from "./sort";

const context = defaultContext(40);

/** Park over Slots that are all alike (no Hot Plate, no green or orange Fire): descending, row-major. */
const planSort = (board: Board, ctx: typeof context) =>
  planPark(
    board,
    ctx,
    parkedLayout(
      { ...board, fires: board.fires.map(() => FIRE.none) },
      { slotEffectBase: 1, fireEffectBase: 1 }
    ).order
  );

/** Replays the plan through the simulator, checking each step's Prediction. */
const replay = (board: Board, steps: ReturnType<typeof planPark>): Board => {
  let current = board;
  for (const step of steps) {
    const outcome = drag(current, context, step.from, step.to);
    expect(outcome.kind === "move" || outcome.kind === "swap").toBe(true);
    if (outcome.kind === "refused") {
      return current;
    }
    expect(outcome.board).toEqual(step.prediction);
    current = outcome.board;
  }
  return current;
};

describe("sortDrag", () => {
  it("refuses a drag onto an equal Tier, which would Merge", () => {
    const board = parseBoard(["5 5 4 ."]);
    expect(sortDrag(board, context, 0, 1).kind).toBe("refused");
    expect(sortDrag(board, context, 0, 2).kind).toBe("swap");
    expect(sortDrag(board, context, 0, 3).kind).toBe("move");
  });
});

describe("planPark over equal Slots", () => {
  it("sorts descending by Tier over the owned Slots in row-major order", () => {
    const board = parseBoard(["2 5 . 3 4", "1 # 6"]);
    const steps = planSort(board, context);

    expect(formatBoard(replay(board, steps)).slice(0, 2)).toEqual([
      "6 5 4 3 2 # # # # # # # # # #",
      "1 # . # # # # # # # # # # # #",
    ]);
  });

  it("leaves an Unreadable Slot where it is and sorts around it", () => {
    const board = parseBoard(["1 ? 3 2"]);
    const steps = planSort(board, context);

    expect(formatBoard(replay(board, steps))).toEqual([
      "3 ? 2 1 # # # # # # # # # # #",
    ]);
    expect(steps.flatMap((s) => [s.from, s.to])).not.toContain(1);
  });

  it("returns no steps for a sorted Board", () => {
    expect(planSort(parseBoard(["5 4 4 3 . ."]), context)).toEqual([]);
  });

  it("uses the fewest drags: misplaced pieces minus cycles", () => {
    // A 3-cycle sorts in two drags.
    expect(planSort(parseBoard(["1 3 2"]), context)).toHaveLength(2);
    // [2,2,1,3,3,1]: the last 1 is in place; the other five split into a
    // 3-cycle and a 2-cycle, so three drags (a single 5-cycle would be four).
    expect(planSort(parseBoard(["2 2 1 3 3 1"]), context)).toHaveLength(3);
  });

  it("never merges and always sorts random Boards with many equal Tiers", () => {
    let state = 987_654_321;
    const next = () => {
      state = (state * 16_807) % 2_147_483_647;
      return state / 2_147_483_647;
    };
    for (let i = 0; i < 300; i++) {
      const rows = Array.from({ length: 8 }, () =>
        Array.from({ length: 15 }, () => {
          const r = next();
          return r < 0.1
            ? "#"
            : r < 0.3
              ? "."
              : String(1 + Math.floor(next() * 6));
        }).join(" ")
      );
      const board = parseBoard(rows);
      const sorted = replay(board, planSort(board, context));
      const tiers = sorted.positions.flatMap((p) =>
        p.kind === "slot" ? [p.sushi === null ? 0 : (p.sushi as number)] : []
      );
      expect(tiers).toEqual([...tiers].sort((a, b) => b - a));
    }
  });
});

describe("planPark", () => {
  it("reaches the Parked layout with Moves and Swaps only, never a Merge", () => {
    const fires = [FIRE.charcoal, FIRE.barium, FIRE.charcoal, FIRE.none];
    const board = parseBoard(["3 9 . 7h", "5 5 2 8"], fires);
    const model = { slotEffectBase: 1, fireEffectBase: 1 };
    const layout = parkedLayout(board, model);
    const steps = planPark(board, context, layout.order);
    expect(steps.length).toBeGreaterThan(0);
    expect(formatBoard(replay(board, steps))).toEqual(
      formatBoard(layout.board)
    );
  });
});
