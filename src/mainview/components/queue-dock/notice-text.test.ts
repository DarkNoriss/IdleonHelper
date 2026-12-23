import { describe, expect, test } from "bun:test";
import { noticeText } from "./notice-text";

const frozeAt = new Date(2026, 11, 23, 8, 5).getTime();

describe("notice text", () => {
  test("says what ended, when the game froze and what to do", () => {
    expect(
      noticeText({ id: "1", kind: "ended", scriptName: "Compass", frozeAt })
    ).toBe(
      "Compass ended: the game froze at 08:05. About the last 30 s may be lost. Start it again from its page."
    );
  });

  test("says what the Script adds, before what to do", () => {
    expect(
      noticeText({
        id: "1",
        kind: "ended",
        scriptName: "Place Traps",
        frozeAt,
        note: "Some characters may have no trap now.",
      })
    ).toContain(
      "lost. Some characters may have no trap now. Start it again from its page."
    );
  });
});
