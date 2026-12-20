import { describe, expect, it } from "bun:test";
import {
  milestones,
  sessionStatus,
  sessionTiles,
  sessionsWithSummary,
} from "./session-view";
import { at, cycle, threeCycles } from "./testing/session-fixtures";

describe("the status strip of a live Auto session", () => {
  it("shows the Cycle number, then the next Cycle's time and reason", () => {
    const status = sessionStatus({
      summaries: [
        cycle(),
        cycle({ start: at(10, 30), end: at(10, 33), nextCycleAt: at(11, 0) }),
      ],
      running: false,
      now: at(10, 40),
    });
    expect(status).toEqual({
      tone: "info",
      cycle: "Cycle 2 done",
      text: "next Cycle at 11:00 (in 20 min) — fuel for the next Cook",
    });
  });

  it("says a Cycle is running while Auto's item runs", () => {
    const status = sessionStatus({
      summaries: [cycle()],
      running: true,
      now: at(10, 31),
    });
    expect(status.cycle).toBe("Cycle 2 running");
  });

  it("shows a Record hold with the Board's fill and the planned score", () => {
    const status = sessionStatus({
      summaries: [
        cycle({
          hold: {
            kind: "record",
            holding: true,
            filled: 54,
            owned: 70,
            plannedCombo: 2610,
            record: 692,
          },
        }),
      ],
      running: false,
      now: at(10, 5),
    });
    expect(status.tone).toBe("hold");
    expect(status.text).toBe(
      "Record hold: 54 of 70 Slots, holding for a Combo record, planned 2,610 vs best 692 — next Cycle at 10:30 (in 25 min)"
    );
  });

  it("shows a Fill hold with the Board's fill and why, in words a player reads", () => {
    const status = sessionStatus({
      summaries: [
        cycle({
          hold: {
            kind: "fill",
            holding: true,
            filled: 54,
            owned: 70,
            plannedCombo: null,
            record: 0,
          },
        }),
      ],
      running: false,
      now: at(10, 5),
    });
    expect(status.tone).toBe("hold");
    expect(status.text).toBe(
      "Fill hold: 54 of 70 Slots — with Heat of the East Wind, Auto Cooks the Board full before every Burst so the Wind chains have no gaps — next Cycle at 10:30 (in 25 min)"
    );
  });

  it("a Fill hold that comes back with the next Cook's fuel, under a minute (#267): the wait in seconds", () => {
    const status = sessionStatus({
      summaries: [
        cycle({
          nextCycleAt: at(10, 5) + 25_000,
          nextCycleWhy: "fuel for the next Cook of Tier 35 in 25 s",
          hold: {
            kind: "fill",
            holding: true,
            filled: 54,
            owned: 70,
            plannedCombo: null,
            record: 0,
          },
        }),
      ],
      running: false,
      now: at(10, 5),
    });
    expect(status.text).toBe(
      "Fill hold: 54 of 70 Slots — with Heat of the East Wind, Auto Cooks the Board full before every Burst so the Wind chains have no gaps — next Cycle at 10:05 (in 25 s)"
    );
  });

  it("a Fill hold with Combo Meter adds its planned Combo against the record", () => {
    const status = sessionStatus({
      summaries: [
        cycle({
          hold: {
            kind: "fill",
            holding: true,
            filled: 54,
            owned: 70,
            plannedCombo: 22265,
            record: 692,
          },
        }),
      ],
      running: false,
      now: at(10, 5),
    });
    expect(status.text).toContain("planned Combo 22,265 vs best 692");
  });

  it("reads a summary kept before the Fill hold (no hold field) as no hold", () => {
    const { hold: _, ...old } = cycle({});
    const status = sessionStatus({
      summaries: [old],
      running: false,
      now: at(10, 5),
    });
    expect(status.tone).toBe("info");
  });

  it("shows the next Cycle once a Record hold is off (the record Burst went)", () => {
    const status = sessionStatus({
      summaries: [
        cycle({
          hold: {
            kind: "record",
            holding: false,
            filled: 70,
            owned: 70,
            plannedCombo: 2610,
            record: 692,
          },
        }),
      ],
      running: false,
      now: at(10, 5),
    });
    expect(status.tone).toBe("info");
    expect(status.text).toBe(
      "next Cycle at 10:30 (in 25 min) — fuel for the next Cook"
    );
  });

  it("shows a Frozen-Frame back-off", () => {
    const status = sessionStatus({
      summaries: [
        cycle({
          result: "frozen",
          nextCycleAt: at(10, 4),
          nextCycleWhy: "Frozen Frames: the session is locked",
        }),
      ],
      running: false,
      now: at(10, 2),
    });
    expect(status).toEqual({
      tone: "warn",
      cycle: "Cycle 1 frozen",
      text: "Frozen Frames, no input sent: backing off until 10:04 (in 2 min) — Frozen Frames: the session is locked",
    });
  });

  it("shows a failed Cycle with its retry", () => {
    const status = sessionStatus({
      summaries: [
        cycle({
          result: "failed",
          nextCycleAt: at(10, 7),
          nextCycleWhy: "a failed Cycle tries again in 5 min",
        }),
      ],
      running: false,
      now: at(10, 2),
    });
    expect(status.tone).toBe("error");
    expect(status.text).toBe(
      "retry at 10:07 (in 5 min) — a failed Cycle tries again in 5 min"
    );
  });
});

describe("the session tiles", () => {
  it("sum the session from its first Cycle's start to its last's end", () => {
    const tiles = sessionTiles(threeCycles());
    expect(tiles.runningMs).toBe(63 * 60_000);
    expect(tiles.cycles).toBe(3);
    expect(tiles.progressNow).toBe(2e6);
    expect(tiles.progressGained).toBe(1e6);
    // 1e6 over 63 minutes.
    expect(tiles.progressPerHour).toBeCloseTo(952_381, 0);
    expect(tiles.highestTier).toEqual({ start: 40, now: 41 });
    expect(tiles.bucksPerHour).toEqual({ start: 2e8, now: 3e8 });
    expect(tiles.knowledgeLevels).toBe(3);
    expect(tiles.upgradesBought).toBe(2);
  });

  it("show the best Combo from start to now with its bucks multi", () => {
    const { bestCombo } = sessionTiles(threeCycles());
    expect(bestCombo.start).toBe(692);
    expect(bestCombo.now).toBe(900);
    // 1 + 692^0.3 and 1 + 900^0.3 (under 1,500 the multi is that alone).
    expect(bestCombo.multiStart).toBeCloseTo(8.112, 2);
    expect(bestCombo.multiNow).toBeCloseTo(8.696, 2);
  });

  it("take the highest Tier at the start from below the first Cycle's new Tiers", () => {
    const tiles = sessionTiles([
      cycle({ highestTier: 42, newTiers: [41, 42] }),
    ]);
    expect(tiles.highestTier).toEqual({ start: 40, now: 42 });
  });
});

describe("the milestones", () => {
  it("list new Tiers, Combo records, purchases and Knowledge levels, newest first", () => {
    expect(milestones(threeCycles())).toEqual([
      {
        at: at(11, 3),
        cycle: 3,
        kind: "knowledge",
        text: "Knowledge T60 +2, T61 +1",
      },
      { at: at(10, 33), cycle: 2, kind: "tier", text: "new Tier 41" },
      {
        at: at(10, 33),
        cycle: 2,
        kind: "combo",
        text: "Combo record 692 -> 900",
      },
      {
        at: at(10, 33),
        cycle: 2,
        kind: "purchase",
        text: "bought Combo Meter Lv 1, Sushi Slot Lv 12",
      },
    ]);
  });
});

describe("the session list as Cycle summaries land", () => {
  const old = { id: "old", start: at(8, 0), end: at(9, 0), cycles: 4 };

  it("adds a new session first", () => {
    const summary = cycle();
    expect(sessionsWithSummary([old], { sessionId: "new", summary })).toEqual([
      { id: "new", start: at(10, 0), end: at(10, 2), cycles: 1 },
      old,
    ]);
  });

  it("counts a Cycle into its session and moves it first", () => {
    const live = { id: "live", start: at(7, 0), end: at(7, 30), cycles: 2 };
    const summary = cycle();
    expect(
      sessionsWithSummary([old, live], { sessionId: "live", summary })
    ).toEqual([
      { id: "live", start: at(7, 0), end: at(10, 2), cycles: 3 },
      old,
    ]);
  });
});
