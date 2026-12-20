// What the page shows of Auto's Live Cycle (#278): the plan panel while
// Auto's Queue item is in the Queue, and the strip while a Cycle runs. The
// components only lay these out.

import type { LiveCycle, LiveStepState } from "@/shared/sushi/live-cycle";
import type { NextStep } from "@/shared/sushi/next-steps";
import type { SessionStatus } from "./session-view";

/** "42 s", "3 min 05 s". */
export const elapsed = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60
    ? `${s} s`
    : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
};

export type LivePanelStep = NextStep & { readonly state: LiveStepState | null };

export type LivePanel = {
  readonly title: string;
  /** Where the plan comes from: "screen, Cycle 4" or "screen, Cycle 4 end". */
  readonly chip: string;
  readonly steps: readonly LivePanelStep[];
  /** Shown when there is no step yet (before Auto's first read). */
  readonly empty: string | null;
  readonly now: LiveCycle["now"];
  /** "Cooks 3 · Merges 12 · Slots 58 of 61 · next Cook's fuel in 25 s". */
  readonly counters: string;
  /** How a Cycle that did not end done stopped: the step and the reason. */
  readonly ended: string | null;
};

const ENDED: Record<
  Exclude<LiveCycle["phase"], "running" | "between">,
  string
> = {
  failed: "failed",
  frozen: "ended on Frozen Frames",
  stopped: "stopped",
};

/** The Slots and fuel-wait part of the counters, under a Fill hold's wait. */
const slotsText = (c: LiveCycle["counters"], now: number): string[] => [
  ...(c.filled === null || c.owned === null
    ? []
    : [`Slots ${c.filled} of ${c.owned}`]),
  ...(c.fuelAt === null
    ? []
    : [`next Cook's fuel in ${elapsed(c.fuelAt - now)}`]),
];

export const livePanel = (live: LiveCycle, now: number): LivePanel => {
  const c = live.counters;
  const counters = [
    `Cooks ${c.cooks}`,
    `Merges ${c.merges}`,
    ...slotsText(c, now),
  ].join(" · ");
  if (live.phase === "running") {
    return {
      title: "what Auto is doing",
      chip: `screen, Cycle ${live.cycle}`,
      steps: live.steps,
      empty:
        live.steps.length === 0
          ? "Auto is opening the station and reading the Board…"
          : null,
      now: live.now,
      counters,
      ended: null,
    };
  }
  if (live.phase === "between" && live.end?.steps != null) {
    return {
      title: "what Auto does next Cycle",
      chip: `screen, Cycle ${live.cycle} end`,
      steps: live.end.steps.map((s) => ({ ...s, state: null })),
      empty: null,
      now: live.now,
      counters,
      ended: null,
    };
  }
  const at = live.steps.find((s) => s.state === "now");
  return {
    // These are the ended Cycle's own steps, not the next Cycle's.
    title: `where Cycle ${live.cycle} ended`,
    chip: `screen, Cycle ${live.cycle} end`,
    steps: live.steps,
    empty:
      live.steps.length === 0 ? "the Cycle ended before Auto planned it" : null,
    now: live.now,
    counters,
    ended:
      live.phase === "between"
        ? null
        : `Cycle ${live.cycle} ${ENDED[live.phase]}${at === undefined ? "" : ` at "${at.decision}"`} — ${live.end?.why ?? ""}`,
  };
};

/**
 * The status strip while a Cycle runs: the now step's decision, the time
 * since the Cycle started and, under a Fill hold's wait, the Slots and the
 * next Cook's fuel. Null once the Cycle ended: the summaries tell the rest.
 */
export const liveStatus = (
  live: LiveCycle,
  now: number
): SessionStatus | null => {
  if (live.phase !== "running") {
    return null;
  }
  const step = live.steps.find((s) => s.state === "now");
  const waiting = live.counters.fuelAt !== null;
  return {
    tone: waiting ? "hold" : "info",
    cycle: `Cycle ${live.cycle}`,
    text: [
      `${step?.decision ?? "opening the station and reading the Board"} — ${elapsed(now - live.startedAt)} in`,
      ...(waiting ? [slotsText(live.counters, now).join(", ")] : []),
    ].join(" — "),
  };
};
