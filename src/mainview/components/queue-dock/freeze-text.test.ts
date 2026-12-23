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
    expect(activityLine(blocked({ kind: "no-proof" }))).toBe(
      "queue blocked · the game may be frozen, the app cannot be sure; restart it yourself · next look 19:12"
    );
  });

  test("while it looks there is no time", () => {
    expect(activityLine(blocked({ kind: "no-proof" }, null))).toEndWith(
      "· looking"
    );
  });

  test("the button reads look now", () => {
    expect(BUTTON_TEXT["look-now"]).toBe("look now");
  });

  test("the engine tile says blocked where it would say idle or running", () => {
    expect(engineTile(null, false)).toBe("idle");
    expect(engineTile(null, true)).toBe("running");
    expect(engineTile(blocked({ kind: "no-proof" }), false)).toBe("blocked");
    expect(engineTile(blocked({ kind: "no-proof" }), true)).toBe("blocked");
  });
});
