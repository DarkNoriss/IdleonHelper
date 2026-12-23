import { describe, expect, test } from "bun:test";
import type { FreezeState } from "../../shared/freeze";
import { createFreezeBoard } from "./freeze-board";

const boardWith = (names: string[]) => {
  const published: FreezeState[] = [];
  const board = createFreezeBoard((state) => published.push(state));
  for (const scriptName of names) {
    board.addNotice({ kind: "ended", scriptName, frozeAt: 1 });
  }
  const shown = () => published.at(-1)?.notices.map((n) => n.scriptName);
  return { board, shown };
};

describe("freeze board", () => {
  test("keeps the newest five notices, the newest first", () => {
    const { shown } = boardWith(["a", "b", "c", "d", "e", "f"]);
    expect(shown()).toEqual(["f", "e", "d", "c", "b"]);
  });

  test("closes one notice and keeps the others", () => {
    const { board, shown } = boardWith(["a", "b", "c"]);
    board.closeNotice(board.get().notices[1]!.id);
    expect(shown()).toEqual(["c", "a"]);
  });
});
