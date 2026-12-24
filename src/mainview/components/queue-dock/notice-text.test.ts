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

  test("a restart that worked: when, how long and what was lost", () => {
    const restarted = {
      id: "1",
      kind: "restarted",
      at: new Date(2026, 11, 23, 18, 57).getTime(),
      tookMs: 5 * 60_000 + 10_000,
      lostMs: 29_600,
    } as const;
    expect(noticeText(restarted)).toBe(
      "Game restarted at 18:57, back after 5 min, about 30 s of play lost."
    );
    expect(noticeText({ ...restarted, tookMs: 41_000 })).toContain(
      "back after 41 s"
    );
  });

  test("a restart that was stopped: the game stays closed", () => {
    expect(
      noticeText({ id: "1", kind: "stays-closed", at: frozeAt })
    ).toContain("08:05 after the app had closed the game: it stays closed");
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
