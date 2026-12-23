import { useMemo } from "react";
import { TermSelect } from "@/components/terminal/term-select";
import { formatDurationHours } from "@/lib/format-duration";
import { notateNumber } from "@/lib/notateNumber";
import { cn } from "@/lib/utils";
import type { SessionInfo } from "@/shared/sessions";
import type { CycleSummary } from "@/shared/sushi/cycle-summary";
import type { LiveCycle } from "@/shared/sushi/live-cycle";
import { liveStatus } from "./live-view";
import { Panel } from "./panel";
import { ProgressChart } from "./progress-chart";
import {
  chartPoints,
  clock,
  count,
  milestones as milestonesOf,
  type SessionStatus,
  sessionStatus,
  sessionTiles,
} from "./session-view";

/** What the page knows of Auto sessions (#250, #254): all of it is read, none clicked. */
export type AutoSessionView = {
  /** The sessions kept on disk, newest first. */
  readonly sessions: readonly SessionInfo[];
  /** The session the panel shows; null when there is none. */
  readonly selectedId: string | null;
  /** The shown session's Cycle summaries, in order. */
  readonly summaries: readonly CycleSummary[];
  /** The session of Auto's Queue item, while it is in the Queue. */
  readonly live: {
    readonly id: string;
    readonly running: boolean;
    readonly summaries: readonly CycleSummary[];
    /** Auto's Live Cycle of this session (#278); null when none is known. */
    readonly liveCycle: LiveCycle | null;
  } | null;
  readonly now: number;
  readonly onSelect: (sessionId: string) => void;
};

const HOUR_MS = 3_600_000;

const STRIP_TONE: Record<SessionStatus["tone"], string> = {
  info: "border-border text-text-dim",
  hold: "border-amber text-amber",
  warn: "border-warn text-warn",
  error: "border-destructive text-destructive",
};

/** The status strip at the top of the page while a session is live. */
export const SessionStrip = ({ view }: { view: AutoSessionView }) => {
  if (view.live === null) {
    return null;
  }
  const status =
    (view.live.liveCycle === null
      ? null
      : liveStatus(view.live.liveCycle, view.now)) ??
    sessionStatus({
      summaries: view.live.summaries,
      running: view.live.running,
      now: view.now,
    });
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[5px] border bg-panel px-3 py-1.5 font-mono text-[11px]",
        STRIP_TONE[status.tone]
      )}
      data-session-strip={status.tone}
    >
      <span className="text-primary">auto</span>
      <b className="font-medium text-foreground">{status.cycle}</b>
      <span className="min-w-0 break-words">{status.text}</span>
    </div>
  );
};

const Tile = ({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) => (
  <div className="rounded-[4px] border border-border-soft bg-surface px-2.5 py-1.5 font-mono">
    <div className="text-[9px] tracking-[0.8px] text-text-muted uppercase">
      {label}
    </div>
    <div className="text-[13px] font-medium text-foreground">{value}</div>
    {sub && <div className="text-[10px] text-text-dim">{sub}</div>}
  </div>
);

const pad2 = (n: number) => String(n).padStart(2, "0");

/** `MM-DD HH:MM`, local. */
const dayClock = (ms: number) => {
  const d = new Date(ms);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${clock(ms)}`;
};

const MILESTONE_ICON = {
  tier: "▲",
  combo: "◆",
  purchase: "●",
  knowledge: "✦",
} as const;

const MILESTONE_COLOR = {
  tier: "text-success",
  combo: "text-amber",
  purchase: "text-info",
  knowledge: "text-text-dim",
} as const;

const CyclesTable = ({ summaries }: { summaries: readonly CycleSummary[] }) => (
  <details className="font-mono text-[10.5px]">
    <summary className="cursor-pointer text-text-dim select-none">
      Cycles ({summaries.length})
    </summary>
    <div className="mt-1.5 max-h-[260px] overflow-auto">
      <table className="w-full border-collapse text-left whitespace-nowrap">
        <thead className="text-[9.5px] text-text-muted uppercase">
          <tr>
            {[
              "#",
              "end",
              "result",
              "took",
              "Progress",
              "bucks/h",
              "Tier",
              "Combo",
              "Cooks",
              "Merges",
              "next",
            ].map((h) => (
              <th className="px-1.5 py-1 font-normal" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {summaries
            .map((s, i) => ({ s, n: i + 1 }))
            .reverse()
            .map(({ s, n }) => (
              <tr
                className="border-t border-border-soft text-text-dim"
                data-cycle-row={n}
                key={n}
                title={s.nextCycleWhy}
              >
                <td className="px-1.5 py-0.5 text-text-muted">{n}</td>
                <td className="px-1.5 py-0.5">{clock(s.end)}</td>
                <td
                  className={cn(
                    "px-1.5 py-0.5",
                    s.result === "done"
                      ? "text-success"
                      : s.result === "failed"
                        ? "text-destructive"
                        : "text-warn"
                  )}
                >
                  {s.result}
                </td>
                <td className="px-1.5 py-0.5">
                  {Math.max(1, Math.round((s.end - s.start) / 60_000))} min
                </td>
                <td className="px-1.5 py-0.5 text-foreground">
                  {notateNumber(s.progressAfter)}
                </td>
                <td className="px-1.5 py-0.5">
                  {notateNumber(s.bucksPerHour)}
                </td>
                <td className="px-1.5 py-0.5">{s.highestTier}</td>
                <td className="px-1.5 py-0.5">
                  {s.cycleCombo === null ? "—" : count(s.cycleCombo)}
                </td>
                <td className="px-1.5 py-0.5">{s.cooks}</td>
                <td className="px-1.5 py-0.5">{s.merges}</td>
                <td className="px-1.5 py-0.5">{clock(s.nextCycleAt)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  </details>
);

const Picker = ({ view }: { view: AutoSessionView }) => (
  <div className="w-[230px]">
    <TermSelect
      aria-label="Auto session"
      onChange={view.onSelect}
      options={view.sessions.map((s) => ({
        value: s.id,
        label: `${dayClock(s.start)} · ${s.cycles} Cycle${s.cycles === 1 ? "" : "s"}${view.live?.id === s.id ? " · live" : ""}`,
      }))}
      value={view.selectedId ?? ""}
    />
  </div>
);

/**
 * The Auto session panel under the Board (#254): tiles, the Progress chart,
 * the milestones, the Cycles table and the session picker. It reads Cycle
 * summaries and clicks nothing.
 */
export const SessionPanel = ({ view }: { view: AutoSessionView }) => {
  const { summaries } = view;
  const derived = useMemo(
    () =>
      summaries.length === 0
        ? null
        : {
            tiles: sessionTiles(summaries),
            milestones: milestonesOf(summaries),
            points: chartPoints(summaries),
          },
    [summaries]
  );

  if (view.sessions.length === 0 || derived === null) {
    return (
      <Panel title="auto session">
        <div className="px-3 py-2.5 font-mono text-[11px] text-text-dim">
          Auto has not run yet
        </div>
      </Panel>
    );
  }
  const { tiles, milestones, points } = derived;

  return (
    <Panel aside={<Picker view={view} />} title="auto session">
      <div className="flex flex-col gap-3 px-3 py-2.5">
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <Tile
            label="running"
            sub={`${tiles.cycles} Cycle${tiles.cycles === 1 ? "" : "s"}`}
            value={formatDurationHours(tiles.runningMs / HOUR_MS)}
          />
          <Tile
            label="Progress"
            sub={`+${notateNumber(tiles.progressGained)} (${notateNumber(tiles.progressPerHour)}/h)`}
            value={notateNumber(tiles.progressNow)}
          />
          <Tile
            label="highest Tier"
            value={`${tiles.highestTier.start} -> ${tiles.highestTier.now}`}
          />
          <Tile
            label="best Combo"
            sub={`bucks x${tiles.bestCombo.multiStart.toFixed(2)} -> x${tiles.bestCombo.multiNow.toFixed(2)}`}
            value={`${count(tiles.bestCombo.start)} -> ${count(tiles.bestCombo.now)}`}
          />
          <Tile
            label="bucks per hour"
            value={`${notateNumber(tiles.bucksPerHour.start)} -> ${notateNumber(tiles.bucksPerHour.now)}`}
          />
          <Tile
            label="Knowledge levels"
            value={String(tiles.knowledgeLevels)}
          />
          <Tile label="upgrades bought" value={String(tiles.upgradesBought)} />
        </div>

        <ProgressChart milestones={milestones} points={points} />

        <div className="flex flex-col gap-0.5 font-mono text-[10.5px]">
          <span className="text-[9.5px] tracking-[0.6px] text-text-muted uppercase">
            milestones
          </span>
          {milestones.length === 0 ? (
            <span className="text-text-dim">none yet</span>
          ) : (
            <ul className="flex max-h-[160px] flex-col gap-0.5 overflow-auto">
              {milestones.map((m) => (
                <li
                  className="text-text-dim"
                  key={`${m.cycle}-${m.kind}-${m.text}`}
                >
                  <span className={MILESTONE_COLOR[m.kind]}>
                    {MILESTONE_ICON[m.kind]}
                  </span>{" "}
                  <span className="text-text-muted">
                    {clock(m.at)} · Cycle {m.cycle}
                  </span>{" "}
                  <span className="text-foreground">{m.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <CyclesTable summaries={summaries} />
      </div>
    </Panel>
  );
};
