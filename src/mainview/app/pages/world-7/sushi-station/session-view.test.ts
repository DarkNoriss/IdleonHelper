import { describe, expect, it } from "bun:test";
import type { CycleSummary } from "@/shared/sushi/cycle-summary";
import { sessionStatus } from "./session-view";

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
