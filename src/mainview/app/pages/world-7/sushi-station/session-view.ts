// What the Auto session view (#254) shows, worked out from an Auto session's
// Cycle summaries (#250) alone: the status strip, the tiles, the milestones
// and the chart's points. The components only lay these out.

import type { SessionInfo } from "@/shared/sessions";
import type {
  CycleSummary,
  CycleSummaryAdded,
} from "@/shared/sushi/cycle-summary";
import { comboMulti } from "@/shared/sushi/rules";
import { upgradeName } from "@/shared/sushi/upgrades";

const MINUTE_MS = 60_000;

const pad2 = (n: number) => String(n).padStart(2, "0");

/** A local clock time, `HH:MM`. */
export const clock = (ms: number): string => {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

/** "in 25 min", or under a minute "in 25 s" (#267: a Fill hold comes back with the next Cook's fuel). */
const inTime = (at: number, now: number): string => {
  const ms = Math.max(0, at - now);
  return ms < MINUTE_MS
    ? `in ${Math.round(ms / 1000)} s`
    : `in ${Math.round(ms / MINUTE_MS)} min`;
};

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
 * Frozen-Frame back-off, a failure's retry, a Fill or Record hold, or the next
 * Cycle's time and reason, from the last Cycle summary.
 */
export const sessionStatus = ({
  summaries,
  running,
  now,
}: {
  summaries: readonly CycleSummary[];
  /** Whether Auto's Queue item is running a Cycle right now. */
  running: boolean;
  now: number;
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
  const when = `${clock(last.nextCycleAt)} (${inTime(last.nextCycleAt, now)})`;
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
  const hold = last.hold;
  if (hold?.holding === true) {
    return {
      tone: "hold",
      cycle,
      text:
        hold.kind === "fill"
          ? `Fill hold: ${hold.filled} of ${hold.owned} Slots — with Heat of the East Wind, Auto Cooks the Board full before every Burst so the Wind chains have no gaps${hold.plannedCombo === null ? "" : `, planned Combo ${count(hold.plannedCombo)} vs best ${count(hold.record)}`} — next Cycle at ${when}`
          : `Record hold: ${hold.filled} of ${hold.owned} Slots, holding for a Combo record, planned ${count(hold.plannedCombo ?? 0)} vs best ${count(hold.record)} — next Cycle at ${when}`,
    };
  }
  return {
    tone: last.result === "refused" ? "warn" : "info",
    cycle,
    text: `next Cycle at ${when} — ${last.nextCycleWhy}`,
  };
};

const HOUR_MS = 60 * MINUTE_MS;

export type SessionTiles = {
  readonly runningMs: number;
  readonly cycles: number;
  readonly progressNow: number;
  readonly progressGained: number;
  readonly progressPerHour: number;
  readonly highestTier: { readonly start: number; readonly now: number };
  readonly bestCombo: {
    readonly start: number;
    readonly now: number;
    readonly multiStart: number;
    readonly multiNow: number;
  };
  readonly knowledgeLevels: number;
  readonly bucksPerHour: { readonly start: number; readonly now: number };
  readonly upgradesBought: number;
};

/** The session panel's tiles, from the first Cycle's start to the last's end. */
export const sessionTiles = (
  summaries: readonly CycleSummary[]
): SessionTiles => {
  const first = summaries[0]!;
  const last = summaries.at(-1)!;
  const runningMs = last.end - first.start;
  const progressGained = last.progressAfter - first.progressBefore;
  const sum = (f: (s: CycleSummary) => number) =>
    summaries.reduce((total, s) => total + f(s), 0);
  return {
    runningMs,
    cycles: summaries.length,
    progressNow: last.progressAfter,
    progressGained,
    progressPerHour: runningMs > 0 ? (progressGained * HOUR_MS) / runningMs : 0,
    highestTier: {
      // The first Cycle's new Tiers were never made before it.
      start:
        first.newTiers.length === 0
          ? first.highestTier
          : Math.min(...first.newTiers) - 1,
      now: last.highestTier,
    },
    bestCombo: {
      start: first.bestComboBefore,
      now: last.bestComboAfter,
      multiStart: comboMulti(first.bestComboBefore),
      multiNow: comboMulti(last.bestComboAfter),
    },
    knowledgeLevels: sum((s) =>
      s.knowledgeLevels.reduce((total, k) => total + k.levels, 0)
    ),
    bucksPerHour: { start: first.bucksPerHour, now: last.bucksPerHour },
    upgradesBought: sum((s) => s.upgradesBought.length),
  };
};

export type MilestoneKind = "tier" | "combo" | "purchase" | "knowledge";

export type Milestone = {
  /** The end of the Cycle that reached it. */
  readonly at: number;
  /** The Cycle's number in the session, from 1. */
  readonly cycle: number;
  readonly kind: MilestoneKind;
  readonly text: string;
};

/** What one Cycle reached, in the order the panel lists a Cycle's milestones. */
const cycleMilestones = (s: CycleSummary, cycle: number): Milestone[] => [
  ...s.newTiers.map((tier) => ({
    at: s.end,
    cycle,
    kind: "tier" as const,
    text: `new Tier ${tier}`,
  })),
  ...(s.bestComboAfter > s.bestComboBefore
    ? [
        {
          at: s.end,
          cycle,
          kind: "combo" as const,
          text: `Combo record ${count(s.bestComboBefore)} -> ${count(s.bestComboAfter)}`,
        },
      ]
    : []),
  ...(s.upgradesBought.length === 0
    ? []
    : [
        {
          at: s.end,
          cycle,
          kind: "purchase" as const,
          text: `bought ${s.upgradesBought.map((u) => `${upgradeName(u.id)} Lv ${u.level}`).join(", ")}`,
        },
      ]),
  ...(s.knowledgeLevels.length === 0
    ? []
    : [
        {
          at: s.end,
          cycle,
          kind: "knowledge" as const,
          text: `Knowledge ${s.knowledgeLevels.map((k) => `T${k.tier} +${k.levels}`).join(", ")}`,
        },
      ]),
];

/** The session's milestones, newest Cycle first. */
export const milestones = (summaries: readonly CycleSummary[]): Milestone[] =>
  summaries
    .map((s, i) => cycleMilestones(s, i + 1))
    .reverse()
    .flat();

export type ChartPoint = {
  readonly cycle: number;
  readonly at: number;
  readonly progress: number;
  /** The milestone kinds this Cycle reached (Knowledge has no marker). */
  readonly marks: readonly Exclude<MilestoneKind, "knowledge">[];
};

/** One chart point per Cycle: its Progress at the end and its markers. */
export const chartPoints = (summaries: readonly CycleSummary[]): ChartPoint[] =>
  summaries.map((s, i) => ({
    cycle: i + 1,
    at: s.end,
    progress: s.progressAfter,
    marks: [
      ...new Set(
        cycleMilestones(s, i + 1)
          .map((m) => m.kind)
          .filter((k) => k !== "knowledge")
      ),
    ],
  }));

/** The session list (newest last Cycle first) after a Cycle summary lands. */
export const sessionsWithSummary = (
  sessions: readonly SessionInfo[],
  { sessionId, summary }: CycleSummaryAdded
): SessionInfo[] => {
  const known = sessions.find((s) => s.id === sessionId);
  const updated: SessionInfo =
    known === undefined
      ? { id: sessionId, start: summary.start, end: summary.end, cycles: 1 }
      : { ...known, end: summary.end, cycles: known.cycles + 1 };
  return [updated, ...sessions.filter((s) => s.id !== sessionId)];
};
