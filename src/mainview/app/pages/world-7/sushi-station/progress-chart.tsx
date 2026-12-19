import { useState } from "react";
import { notateNumber } from "@/lib/notateNumber";
import type { ChartPoint, Milestone } from "./session-view";
import { clock } from "./session-view";

// The Auto session's Progress over time (#254): one point per Cycle on a log
// scale, with a marker per milestone kind. One series, so no series legend;
// the marker key says what each shape means (shape and color, never color
// alone), and the Cycles table below is the chart's table view.

const W = 700;
const H = 190;
const PAD = { left: 54, right: 14, top: 14, bottom: 22 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

type MarkKind = ChartPoint["marks"][number];

const MARK: Record<MarkKind, { label: string; color: string }> = {
  tier: { label: "new Tier", color: "var(--success)" },
  combo: { label: "Combo record", color: "var(--amber)" },
  purchase: { label: "upgrades bought", color: "var(--info)" },
};

/** A marker of `kind` centred on (x, y), 9 px across. */
const Marker = ({ kind, x, y }: { kind: MarkKind; x: number; y: number }) => {
  const { color } = MARK[kind];
  const ring = { stroke: "var(--panel)", strokeWidth: 2 };
  if (kind === "tier") {
    return (
      <path
        d={`M${x} ${y - 5.5} L${x + 5.5} ${y + 4} L${x - 5.5} ${y + 4} Z`}
        fill={color}
        {...ring}
      />
    );
  }
  if (kind === "combo") {
    return (
      <path
        d={`M${x} ${y - 6} L${x + 5} ${y} L${x} ${y + 6} L${x - 5} ${y} Z`}
        fill={color}
        {...ring}
      />
    );
  }
  return <circle cx={x} cy={y} fill={color} r={4.5} {...ring} />;
};

/**
 * Log-scale ticks: the powers of ten inside the domain, else the 1-2-5
 * steps inside it, else its ends.
 */
const logTicks = (lo: number, hi: number): number[] => {
  const inside = (steps: readonly number[]) => {
    const ticks: number[] = [];
    for (let e = Math.floor(lo); e <= Math.ceil(hi); e++) {
      for (const m of steps) {
        const t = e + Math.log10(m);
        if (t >= lo && t <= hi) {
          ticks.push(t);
        }
      }
    }
    return ticks;
  };
  const powers = inside([1]);
  if (powers.length >= 2) {
    return powers;
  }
  const steps = inside([1, 2, 5]);
  return steps.length >= 2 ? steps : [lo, hi];
};

export const ProgressChart = ({
  points,
  milestones,
}: {
  points: readonly ChartPoint[];
  milestones: readonly Milestone[];
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const logs = points.map((p) => Math.log10(Math.max(1, p.progress)));
  const lo0 = Math.min(...logs);
  const hi0 = Math.max(...logs);
  // Under a tenth of a decade the line would be noise: show a tenth.
  const spread = Math.max(0.1, hi0 - lo0);
  const lo = (lo0 + hi0) / 2 - spread / 2 - spread * 0.05;
  const hi = (lo0 + hi0) / 2 + spread / 2 + spread * 0.12;
  const t0 = points[0]!.at;
  const t1 = points.at(-1)!.at;
  const x = (at: number) =>
    PAD.left + (t1 === t0 ? PLOT_W / 2 : ((at - t0) / (t1 - t0)) * PLOT_W);
  const y = (log: number) => PAD.top + (1 - (log - lo) / (hi - lo)) * PLOT_H;
  const xy = points.map((p, i) => ({ x: x(p.at), y: y(logs[i]!) }));
  const line = xy.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join("");
  const used = (Object.keys(MARK) as MarkKind[]).filter((kind) =>
    points.some((p) => p.marks.includes(kind))
  );
  const hovered = hover === null ? null : points[hover]!;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-text-dim">
        <span className="text-text-muted">Progress per Cycle, log scale</span>
        {used.map((kind) => (
          <span className="flex items-center gap-1" key={kind}>
            <svg aria-hidden="true" height={12} viewBox="0 0 12 12" width={12}>
              <Marker kind={kind} x={6} y={6} />
            </svg>
            {MARK[kind].label}
          </span>
        ))}
      </div>
      <div className="relative">
        <svg className="block w-full" viewBox={`0 0 ${W} ${H}`}>
          <title>
            {`Progress over ${points.length} Cycles, ${notateNumber(points[0]!.progress)} to ${notateNumber(points.at(-1)!.progress)}`}
          </title>
          {logTicks(lo, hi).map((t) => (
            <g key={t}>
              <line
                stroke="var(--border-soft)"
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
              />
              <text
                dominantBaseline="middle"
                fill="var(--text-muted)"
                fontFamily="var(--font-mono)"
                fontSize={10}
                textAnchor="end"
                x={PAD.left - 6}
                y={y(t)}
              >
                {notateNumber(Number((10 ** t).toPrecision(3)))}
              </text>
            </g>
          ))}
          {(t1 === t0 ? [t0] : [t0, (t0 + t1) / 2, t1]).map((at, i, all) => (
            <text
              fill="var(--text-muted)"
              fontFamily="var(--font-mono)"
              fontSize={10}
              key={at}
              textAnchor={
                all.length === 1 || i === 1
                  ? "middle"
                  : i === 0
                    ? "start"
                    : "end"
              }
              x={x(at)}
              y={H - 6}
            >
              {clock(at)}
            </text>
          ))}
          {hover !== null && (
            <line
              stroke="var(--text-muted)"
              strokeDasharray="3 3"
              x1={xy[hover]!.x}
              x2={xy[hover]!.x}
              y1={PAD.top}
              y2={PAD.top + PLOT_H}
            />
          )}
          <path
            d={line}
            fill="none"
            stroke="var(--primary)"
            strokeLinejoin="round"
            strokeWidth={2}
          />
          {xy.map((p, i) => (
            <circle
              cx={p.x}
              cy={p.y}
              data-cycle-point={i + 1}
              fill="var(--primary)"
              key={points[i]!.cycle}
              r={hover === i ? 4 : 2.5}
              stroke="var(--panel)"
              strokeWidth={hover === i ? 2 : 0}
            />
          ))}
          {points.map((p, i) =>
            p.marks.map((kind, k) => (
              <g data-marker={kind} key={`${p.cycle}-${kind}`}>
                <Marker kind={kind} x={xy[i]!.x} y={xy[i]!.y - 12 - k * 13} />
              </g>
            ))
          )}
          {/* Hit targets: a full-height band per Cycle, wider than its mark. */}
          {xy.map((p, i) => {
            const left = i === 0 ? PAD.left : (xy[i - 1]!.x + p.x) / 2;
            const right =
              i === xy.length - 1 ? W - PAD.right : (p.x + xy[i + 1]!.x) / 2;
            return (
              <rect
                fill="transparent"
                height={PLOT_H}
                key={points[i]!.cycle}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                width={Math.max(1, right - left)}
                x={left}
                y={PAD.top}
              />
            );
          })}
        </svg>
        {hovered !== null && hover !== null && (
          <div
            className="pointer-events-none absolute top-1 z-10 max-w-[260px] rounded-[4px] border border-border bg-surface px-2 py-1.5 font-mono text-[10px] text-text-dim shadow-md"
            style={
              xy[hover]!.x > W / 2
                ? { right: `${(1 - xy[hover]!.x / W) * 100 + 1}%` }
                : { left: `${(xy[hover]!.x / W) * 100 + 1}%` }
            }
          >
            <div className="text-foreground">
              Cycle {hovered.cycle} · {clock(hovered.at)}
            </div>
            <div>
              Progress{" "}
              <b className="text-foreground">
                {notateNumber(hovered.progress)}
              </b>
            </div>
            {milestones
              .filter((m) => m.cycle === hovered.cycle)
              .map((m) => (
                <div key={`${m.kind}-${m.text}`}>{m.text}</div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
};
