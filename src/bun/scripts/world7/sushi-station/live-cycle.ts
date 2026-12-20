// The Live Cycle tracker (#278): Auto tells it what it already decided and
// did; it keeps the Live Cycle and sends it, at most once per
// `LIVE_SEND_MS`, the last state always. No planning happens here.

import type { Board } from "@/shared/sushi/board";
import type { LiveCycle, LivePhase, LiveStep } from "@/shared/sushi/live-cycle";
import type { NextStep, NextStepKind } from "@/shared/sushi/next-steps";
import { emptySlots } from "@/shared/sushi/optimizer";

/** At most one send per this many ms: 4 a second. */
export const LIVE_SEND_MS = 250;

/** Where Auto's Live Cycle goes: the Script sets it into the app's state. */
export type LiveSink = {
  readonly sessionId: string;
  readonly cycle: number;
  readonly publish: (state: LiveCycle) => void;
  /** The send window; defaults to `LIVE_SEND_MS` (a test passes 0 to see every state). */
  readonly sendMs?: number;
};

/** Auto's own counts, read at each send. */
export type LiveCounts = () => {
  cooks: number;
  merges: number;
  board: Board | null;
};

export type LiveTracker = {
  /** A line Auto logged: the "now" line. */
  say(level: "info" | "warn" | "error", text: string): void;
  /** The steps Auto planned from the screen at the Cycle's start. */
  planned(steps: readonly NextStep[]): void;
  /** Auto starts these planned steps. */
  enter(...kinds: NextStepKind[]): void;
  /** Where the counters come from. */
  counters(counts: LiveCounts): void;
  /** The counts changed. */
  update(): void;
  /** The Fill hold waits for the next Cook's fuel until `at`; null when not. */
  fuelAt(at: number | null): void;
  end(
    phase: Exclude<LivePhase, "running">,
    end: Pick<NonNullable<LiveCycle["end"]>, "steps" | "nextCycleAt" | "why">
  ): void;
  /** Sends the state now. */
  flush(): void;
};

const NOOP: LiveTracker = {
  say: () => {},
  planned: () => {},
  enter: () => {},
  counters: () => {},
  update: () => {},
  fuelAt: () => {},
  end: () => {},
  flush: () => {},
};

const defaultSchedule = (fn: () => void, ms: number): (() => void) => {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
};

export const createLiveTracker = (options: {
  sink?: LiveSink;
  now?: () => number;
  schedule?: (fn: () => void, ms: number) => () => void;
}): LiveTracker => {
  const { sink } = options;
  if (sink === undefined) {
    return NOOP;
  }
  const now = options.now ?? Date.now;
  const schedule = options.schedule ?? defaultSchedule;
  const startedAt = now();
  let phase: LivePhase = "running";
  let steps: LiveStep[] = [];
  let line: LiveCycle["now"] = null;
  let counts: LiveCounts = () => ({ cooks: 0, merges: 0, board: null });
  let fuelAt: number | null = null;
  let end: LiveCycle["end"] = null;
  /** Steps entered before the plan existed. */
  const early = new Set<NextStepKind>();
  /** Auto's latest error line: a failed Cycle's reason. */
  let problem: string | null = null;

  const state = (): LiveCycle => {
    const { cooks, merges, board } = counts();
    const owned =
      board === null
        ? null
        : board.positions.filter((p) => p.kind === "slot").length;
    return {
      sessionId: sink.sessionId,
      cycle: sink.cycle,
      startedAt,
      phase,
      steps,
      now: line,
      counters: {
        cooks,
        merges,
        filled:
          board === null || owned === null ? null : owned - emptySlots(board),
        owned,
        fuelAt,
      },
      end,
    };
  };

  let lastSent = Number.NEGATIVE_INFINITY;
  let cancelTrailing: (() => void) | null = null;
  const flush = (): void => {
    cancelTrailing?.();
    cancelTrailing = null;
    lastSent = now();
    sink.publish(state());
  };
  const send = (): void => {
    // After the end a later send could overwrite the next Cycle's state.
    if (cancelTrailing !== null || end !== null) {
      return;
    }
    const wait = lastSent + (sink.sendMs ?? LIVE_SEND_MS) - now();
    if (wait <= 0) {
      flush();
      return;
    }
    cancelTrailing = schedule(flush, wait);
  };

  flush();
  return {
    say: (level, text) => {
      line = { text, warn: level !== "info" };
      if (level === "error") {
        problem = text;
      }
      send();
    },
    planned: (planned) => {
      // A step Auto played before it planned (the first shop) is done.
      steps = planned.map((s) => ({
        ...s,
        state: early.has(s.kind) ? "done" : "next",
      }));
      send();
    },
    enter: (...kinds) => {
      if (steps.length === 0) {
        for (const k of kinds) {
          early.add(k);
        }
      }
      const last = Math.max(
        ...kinds.map((k) => steps.findIndex((s) => s.kind === k))
      );
      if (last < 0) {
        return;
      }
      steps = steps.map((s, i) =>
        kinds.includes(s.kind)
          ? { ...s, state: "now" }
          : s.state === "now"
            ? { ...s, state: "done" }
            : s.state === "next" && i < last
              ? { ...s, state: "skipped" }
              : s
      );
      send();
    },
    counters: (c) => {
      counts = c;
    },
    update: send,
    fuelAt: (at) => {
      fuelAt = at;
      send();
    },
    end: (ended, e) => {
      phase = ended;
      fuelAt = null;
      steps = steps.map((s) =>
        s.state === "next"
          ? { ...s, state: "skipped" }
          : s.state === "now" && ended === "between"
            ? { ...s, state: "done" }
            : s
      );
      // A failed Cycle's own error line says why; the summary line that
      // follows it does not.
      const why =
        ended === "failed" && problem !== null ? `${problem}; ${e.why}` : e.why;
      end = { at: now(), ...e, why };
      flush();
    },
    flush,
  };
};
