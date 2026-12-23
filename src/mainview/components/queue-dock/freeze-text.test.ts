// What the player reads of a frozen game (#480): each published state gives
// its line and its buttons.

import { describe, expect, test } from "bun:test";
import type { BlockedQueue, BlockReason } from "@/shared/freeze";
import { activityLine, BUTTON_TEXT, engineTile } from "./freeze-text";

const at = (h: number, m: number) => new Date(2026, 11, 23, h, m).getTime();

const blocked = (
  reason: BlockReason,
  nextLookAt: number | null = at(19, 12)
): BlockedQueue => ({
  kind: "blocked",
  reason,
  nextLookAt,
  buttons: ["look-now"],
});

describe("freeze text", () => {
  test("a frozen game: since when, what to do and the next look", () => {
    expect(activityLine(blocked({ kind: "frozen", since: at(18, 53) }))).toBe(
      "queue blocked · the game is frozen since 18:53; restart it yourself · next look 19:12"
    );
  });

  test("no proof: the app cannot be sure", () => {
    expect(
      activityLine(blocked({ kind: "no-proof", because: "local-save" }))
    ).toBe(
      "queue blocked · the game may be frozen, the app cannot be sure (its save on this PC cannot be read); restart it yourself · next look 19:12"
    );
  });

  test("each cause of no proof has its own words", () => {
    const lines = (["local-save", "no-character", "main-menu"] as const).map(
      (because) => activityLine(blocked({ kind: "no-proof", because }))
    );
    expect(new Set(lines).size).toBe(3);
  });

  test("the check: since when the picture stands still and how long it may take", () => {
    const checking = {
      kind: "checking",
      since: at(18, 53),
      limitMs: 237_000,
    } as const;
    expect(activityLine(checking)).toBe(
      "the game looks frozen · checking · picture still since 18:53 · up to 4 min"
    );
    expect(engineTile(checking, true)).toBe("checking");
  });

  test("while it looks there is no time", () => {
    expect(
      activityLine(blocked({ kind: "no-proof", because: "local-save" }, null))
    ).toEndWith("· looking");
  });

  test("another character in play: which one the game froze with, if known", () => {
    expect(
      activityLine(blocked({ kind: "other-character", frozeWith: "Mudkip" }))
    ).toBe(
      "queue blocked · another character is in play than the one the game froze with (Mudkip) · next look 19:12"
    );
    expect(
      activityLine(blocked({ kind: "other-character", frozeWith: null }))
    ).toBe(
      "queue blocked · another character is in play than the one the game froze with · next look 19:12"
    );
  });

  test("the buttons read what they do", () => {
    expect(BUTTON_TEXT["look-now"]).toBe("look now");
    expect(BUTTON_TEXT["go-on"]).toBe("go on with this character");
  });

  test("the engine tile says blocked where it would say idle or running", () => {
    expect(engineTile(null, false)).toBe("idle");
    expect(engineTile(null, true)).toBe("running");
    expect(
      engineTile(blocked({ kind: "no-proof", because: "local-save" }), false)
    ).toBe("blocked");
    expect(
      engineTile(blocked({ kind: "no-proof", because: "local-save" }), true)
    ).toBe("blocked");
  });
});
