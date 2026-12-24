// What the player reads of a frozen game (#480): each published state gives
// its line and its buttons.

import { describe, expect, test } from "bun:test";
import type {
  BlockedQueue,
  BlockReason,
  FreezeActivity,
  RestartFailure,
} from "@/shared/freeze";
import { activityLine as lineAt, BUTTON_TEXT, engineTile } from "./freeze-text";

const at = (h: number, m: number) => new Date(2026, 11, 23, h, m).getTime();

const NOW = at(19, 0);
const activityLine = (activity: FreezeActivity) => lineAt(activity, NOW);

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
    const frozen = { kind: "frozen", since: at(18, 53) } as const;
    expect(activityLine(blocked({ ...frozen, canRestart: false }))).toBe(
      "queue blocked · the game is frozen since 18:53; restart it yourself · next look 19:12"
    );
    expect(activityLine(blocked({ ...frozen, canRestart: true }))).toBe(
      'queue blocked · the game is frozen since 18:53; turn "restart a frozen game" on, or restart it yourself · next look 19:12'
    );
  });

  test("a restart: the step and the time so far", () => {
    const restarting = {
      kind: "restarting",
      step: "starting",
      startedAt: NOW - 67_000,
    } as const;
    expect(activityLine(restarting)).toBe(
      "restarting the game · step 2 of 4: starting · 01:07"
    );
    expect(activityLine({ ...restarting, step: "in-play" })).toContain(
      "step 4 of 4: back in play"
    );
    expect(engineTile(restarting, false)).toBe("restarting");
  });

  test("a stopped restart: what is left of the game, and whether the switch goes on with it", () => {
    expect(
      activityLine(
        blocked({ kind: "stopped", game: "closed", canRestart: true })
      )
    ).toBe(
      'queue blocked · the restart was stopped and the game is closed; turn "restart a frozen game" on again, or bring it back in play yourself · next look 19:12'
    );
    expect(
      activityLine(
        blocked({ kind: "stopped", game: "started", canRestart: false })
      )
    ).toContain("starting or on its main menu; bring it back");
  });

  test("a failed step: which one, and what to do", () => {
    const failed = (because: RestartFailure) =>
      activityLine(blocked({ kind: "step-failed", step: "starting", because }));
    expect(failed("no-process")).toBe(
      "queue blocked · the restart failed at step 2 of 4: starting; Steam did not start the game; look at Steam · next look 19:12"
    );
    expect(failed("no-main-menu")).toContain("main menu did not come");
  });

  test("the player has to bring the character back: which one, if known", () => {
    expect(
      activityLine(blocked({ kind: "name-not-found", frozeWith: "Mudkip" }))
    ).toContain("pick Mudkip and press Play");
    expect(
      activityLine(blocked({ kind: "left-to-player", frozeWith: null }))
    ).toContain("bring the character the game froze with back in play");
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
