// What the Auto session view (#254) shows, worked out from an Auto session's
// Cycle summaries (#250) alone: the status strip, the tiles, the milestones
// and the chart's points. The components only lay these out.

import type { CycleSummary } from "@/shared/sushi/cycle-summary";

const MINUTE_MS = 60_000;

const pad2 = (n: number) => String(n).padStart(2, "0");

/** A local clock time, `HH:MM`. */
export const clock = (ms: number): string => {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

const minutesUntil = (at: number, now: number) =>
  Math.max(0, Math.round((at - now) / MINUTE_MS));

export type SessionStatus = {
  readonly tone: "info" | "hold" | "warn" | "error";
  /** "Cycle 12 done", "Cycle 13 running". */
  readonly cycle: string;
  readonly text: string;
};

/** A count with thousands separators: "2,610". */
export const count = (n: number): string =>
  Math.round(n).toLocaleString("en-US");

/**
 * The status strip of a live Auto session: the Cycle number, then a
 * Frozen-Frame back-off, a failure's retry, a Record hold, or the next
 * Cycle's time and reason, from the last Cycle summary.
 */
export const sessionStatus = ({
  summaries,
  running,
  now,
  slots,
}: {
  summaries: readonly CycleSummary[];
  /** Whether Auto's Queue item is running a Cycle right now. */
  running: boolean;
  now: number;
  /** The Save's Slots, used and owned: a Record hold's fill. */
  slots: { used: number; owned: number };
}): SessionStatus => {
  const last = summaries.at(-1);
  if (last === undefined || running) {
    return {
      tone: "info",
      cycle: `Cycle ${summaries.length + 1} running`,
      text: "Auto is playing this Cycle now",
    };
  }
  const cycle = `Cycle ${summaries.length} ${last.result}`;
  const when = `${clock(last.nextCycleAt)} (in ${minutesUntil(last.nextCycleAt, now)} min)`;
  if (last.result === "frozen") {
    return {
      tone: "warn",
      cycle,
      text: `Frozen Frames, no input sent: backing off until ${when} — ${last.nextCycleWhy}`,
    };
  }
  if (last.result === "failed") {
    return {
      tone: "error",
      cycle,
      text: `retry at ${when} — ${last.nextCycleWhy}`,
    };
  }
  if (last.recordHold !== null) {
    return {
      tone: "hold",
      cycle,
      text: `holding for a Combo record: ${slots.used} of ${slots.owned} Slots, planned ${count(last.recordHold.plannedCombo)} vs best ${count(last.recordHold.record)} — next Cycle at ${when}`,
    };
  }
  return {
    tone: last.result === "refused" ? "warn" : "info",
    cycle,
    text: `next Cycle at ${when} — ${last.nextCycleWhy}`,
  };
};
