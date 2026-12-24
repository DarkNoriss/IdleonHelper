import { describe, expect, test } from "bun:test";
import type { FreezeState } from "../../shared/freeze";
import { createFreezeBoard } from "./freeze-board";

const boardWith = (names: string[]) => {
  const published: FreezeState[] = [];
  const board = createFreezeBoard((state) => published.push(state));
  for (const scriptName of names) {
    board.addNotice({ kind: "ended", scriptName, frozeAt: 1 });
  }
  const shown = () =>
    published
      .at(-1)
      ?.notices.map((n) => (n.kind === "ended" ? n.scriptName : n.kind));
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

  test("a notice about a restart replaces the last one, and no other", () => {
    const { board, shown } = boardWith(["a"]);
    board.addNotice({ kind: "stays-closed", at: 1 });
    board.addNotice({ kind: "ended", scriptName: "b", frozeAt: 1 });
    board.addNotice({ kind: "restarted", at: 2, tookMs: 1, lostMs: 1 });
    expect(shown()).toEqual(["restarted", "b", "a"]);
  });

  test("the switch is off until it is turned on, and stays beside the rest", () => {
    const { board } = boardWith(["a"]);
    expect(board.get().isRestartOn).toBe(false);
    board.setRestartOn(true);
    expect(board.get()).toMatchObject({
      isRestartOn: true,
      notices: [{ scriptName: "a" }],
    });
  });
});
