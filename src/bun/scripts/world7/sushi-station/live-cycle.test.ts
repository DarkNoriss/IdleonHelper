import { describe, expect, it } from "bun:test";
import type { LiveCycle } from "@/shared/sushi/live-cycle";
import type { NextStep, NextStepKind } from "@/shared/sushi/next-steps";
import { createLiveTracker, LIVE_SEND_MS } from "./live-cycle";

const step = (kind: NextStepKind): NextStep => ({
  kind,
  decision: `${kind} decision`,
  reason: `${kind} reason`,
  youDoThis: false,
  sources: ["board read"],
});

/** A clock and timers the test moves by hand. */
const fakeTime = () => {
  let at = 1_000_000;
  const timers: { at: number; fn: () => void }[] = [];
  return {
    now: () => at,
    schedule: (fn: () => void, ms: number) => {
      const t = { at: at + ms, fn };
      timers.push(t);
      return () => {
        timers.splice(timers.indexOf(t), 1);
      };
    },
    advance: (ms: number) => {
      at += ms;
      for (const t of [...timers].sort((a, b) => a.at - b.at)) {
        if (t.at <= at) {
          timers.splice(timers.indexOf(t), 1);
          t.fn();
        }
      }
    },
  };
};

const recording = () => {
  const sent: LiveCycle[] = [];
  return {
    sent,
    sink: {
      sessionId: "item-1",
      cycle: 3,
      publish: (s: LiveCycle) => sent.push(s),
    },
  };
};

const states = (s: LiveCycle) =>
  Object.fromEntries(s.steps.map((x) => [x.kind, x.state]));

describe("the Live Cycle tracker", () => {
  it("marks the planned steps as Auto enters them, back to a Cook after a Burst", () => {
    const time = fakeTime();
    const { sent, sink } = recording();
    const live = createLiveTracker({
      sink,
      now: time.now,
      schedule: time.schedule,
    });
    live.planned(
      (
        [
          "buy",
          "slots",
          "fires",
          "cook-tier",
          "cook",
          "burst",
          "park",
          "sleep",
        ] as const
      ).map(step)
    );
    live.enter("slots", "fires");
    live.flush();
    expect(states(sent.at(-1)!)).toEqual({
      buy: "skipped",
      slots: "now",
      fires: "now",
      "cook-tier": "next",
      cook: "next",
      burst: "next",
      park: "next",
      sleep: "next",
    });
    live.enter("cook");
    live.enter("burst");
    live.enter("cook");
    live.flush();
    expect(states(sent.at(-1)!)).toMatchObject({
      slots: "done",
      fires: "done",
      "cook-tier": "skipped",
      cook: "now",
      burst: "done",
      park: "next",
    });
    // A kind the plan does not hold moves no marker.
    live.enter("saffron");
    live.flush();
    expect(states(sent.at(-1)!).cook).toBe("now");
  });

  it("starts running with the session, Cycle number and start time", () => {
    const time = fakeTime();
    const { sent, sink } = recording();
    createLiveTracker({ sink, now: time.now, schedule: time.schedule });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      sessionId: "item-1",
      cycle: 3,
      startedAt: time.now(),
      phase: "running",
      steps: [],
      end: null,
    });
  });

  it("sends at most 4 states a second, and always the last", () => {
    const time = fakeTime();
    const { sent, sink } = recording();
    let merges = 0;
    const live = createLiveTracker({
      sink,
      now: time.now,
      schedule: time.schedule,
    });
    live.counters(() => ({ cooks: 2, merges, board: null }));
    const before = sent.length;
    // A burst of Merges, one every 10 ms for a second.
    for (let i = 0; i < 100; i++) {
      merges++;
      live.say("info", `merge ${merges}`);
      time.advance(10);
    }
    expect(sent.length - before).toBeLessThanOrEqual(4);
    time.advance(LIVE_SEND_MS);
    expect(sent.at(-1)!.counters.merges).toBe(100);
    expect(sent.at(-1)!.now).toEqual({ text: "merge 100", warn: false });
    live.end("between", {
      steps: [step("sleep")],
      nextCycleAt: 5,
      why: "fuel",
    });
    expect(sent.at(-1)).toMatchObject({
      phase: "between",
      end: { at: time.now(), nextCycleAt: 5, why: "fuel" },
    });
  });

  it("ends with the now step done and the steps never reached skipped", () => {
    const time = fakeTime();
    const { sent, sink } = recording();
    const live = createLiveTracker({
      sink,
      now: time.now,
      schedule: time.schedule,
    });
    live.planned((["cook", "burst", "park"] as const).map(step));
    live.enter("cook");
    live.say("error", "stop — the game took none of the last drags");
    live.end("failed", {
      steps: null,
      nextCycleAt: 9,
      why: "the Cycle failed",
    });
    const last = sent.at(-1)!;
    expect(last.phase).toBe("failed");
    expect(states(last)).toEqual({
      cook: "now",
      burst: "skipped",
      park: "skipped",
    });
    expect(last.now).toEqual({
      text: "stop — the game took none of the last drags",
      warn: true,
    });
  });

  it("keeps a step Auto played before it planned as done", () => {
    const time = fakeTime();
    const { sent, sink } = recording();
    const live = createLiveTracker({
      sink,
      now: time.now,
      schedule: time.schedule,
    });
    live.enter("buy");
    live.planned((["buy", "slots", "cook"] as const).map(step));
    live.enter("slots");
    live.flush();
    expect(states(sent.at(-1)!)).toEqual({
      buy: "done",
      slots: "now",
      cook: "next",
    });
  });

  it("gives a failed Cycle its error line as the reason, and sends nothing after the end", () => {
    const time = fakeTime();
    const { sent, sink } = recording();
    const live = createLiveTracker({
      sink,
      now: time.now,
      schedule: time.schedule,
    });
    live.say("error", "stop — 30 plans and the Board is still not done");
    live.end("failed", {
      steps: null,
      nextCycleAt: 9,
      why: "tried again in 5 min",
    });
    const count = sent.length;
    live.say("warn", "exit cleanup skipped");
    time.advance(LIVE_SEND_MS * 2);
    expect(sent).toHaveLength(count);
    expect(sent.at(-1)!.end!.why).toBe(
      "stop — 30 plans and the Board is still not done; tried again in 5 min"
    );
  });

  it("does nothing without a sink", () => {
    const live = createLiveTracker({});
    live.planned([step("cook")]);
    live.enter("cook");
    live.end("between", { steps: null, nextCycleAt: null, why: "" });
  });
});
