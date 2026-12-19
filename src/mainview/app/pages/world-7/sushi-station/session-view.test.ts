import { describe, expect, it } from "bun:test";
import type { CycleSummary } from "@/shared/sushi/cycle-summary";
import { milestones, sessionStatus, sessionTiles } from "./session-view";

/** A local clock time on a fixed day, so the strip's times read the same anywhere. */
const at = (h: number, m: number) => new Date(2026, 11, 19, h, m).getTime();

/** One Cycle summary with quiet defaults; each fixture states what it tests. */
const cycle = (over: Partial<CycleSummary> = {}): CycleSummary => ({
  start: at(10, 0),
  end: at(10, 2),
  result: "done",
  progressBefore: 1e6,
  progressAfter: 1.2e6,
  highestTier: 40,
  newTiers: [],
  bestComboBefore: 692,
  bestComboAfter: 692,
  cycleCombo: 310,
  bucks: 5e9,
  bucksPerHour: 2e8,
  fuel: 1e9,
  bottleneck: "fuel",
  cooks: 6,
  merges: 9,
  windLifts: 3,
  saltLifts: 0,
  creations: [{ tier: 36, count: 6 }],
  upgradesBought: [],
  fireChanges: [],
  slotMoves: { done: 0, deferred: 0 },
  shakersUsed: [],
  unreadable: [],
  knowledgeLevels: [],
  recordHold: null,
  nextCycleAt: at(10, 30),
  nextCycleWhy: "fuel for the next Cook",
  ...over,
});

const slots = { used: 54, owned: 70 };

describe("the status strip of a live Auto session", () => {
  it("shows the Cycle number, then the next Cycle's time and reason", () => {
    const status = sessionStatus({
      summaries: [
        cycle(),
        cycle({ start: at(10, 30), end: at(10, 33), nextCycleAt: at(11, 0) }),
      ],
      running: false,
      now: at(10, 40),
      slots,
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
      slots,
    });
    expect(status.cycle).toBe("Cycle 2 running");
  });

  it("shows a Record hold with the Board's fill and the planned score", () => {
    const status = sessionStatus({
      summaries: [cycle({ recordHold: { plannedCombo: 2610, record: 692 } })],
      running: false,
      now: at(10, 5),
      slots,
    });
    expect(status.tone).toBe("hold");
    expect(status.text).toBe(
      "holding for a Combo record: 54 of 70 Slots, planned 2,610 vs best 692 — next Cycle at 10:30 (in 25 min)"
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
      slots,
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
      slots,
    });
    expect(status.tone).toBe("error");
    expect(status.text).toBe(
      "retry at 10:07 (in 5 min) — a failed Cycle tries again in 5 min"
    );
  });
});

/** Three Cycles: a quiet one, one with a new Tier, a record and purchases, one with Knowledge. */
const threeCycles = (): CycleSummary[] => [
  cycle(),
  cycle({
    start: at(10, 30),
    end: at(10, 33),
    progressBefore: 1.2e6,
    progressAfter: 1.5e6,
    highestTier: 41,
    newTiers: [41],
    bestComboAfter: 900,
    cycleCombo: 900,
    upgradesBought: [
      { id: 39, level: 1 },
      { id: 0, level: 12 },
    ],
    nextCycleAt: at(11, 0),
  }),
  cycle({
    start: at(11, 0),
    end: at(11, 3),
    progressBefore: 1.5e6,
    progressAfter: 2e6,
    highestTier: 41,
    bestComboBefore: 900,
    bestComboAfter: 900,
    bucksPerHour: 3e8,
    knowledgeLevels: [
      { tier: 60, levels: 2 },
      { tier: 61, levels: 1 },
    ],
    nextCycleAt: at(11, 30),
  }),
];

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
