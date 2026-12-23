// The Research EXP of the next 30 days in total: planned again every day
// against the layout as it is (#421). In percent of what that layout earns in
// the whole time, since the EXP itself is not known until it is measured.
import { useState } from "react";
import type { ResearchForecast } from "@/shared/research/forecast";
import { lengthOf } from "./forecast-words";

const W = 420;
const H = 150;
const PAD = { left: 38, right: 10, top: 8, bottom: 20 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

const SERIES = [
  { key: "planned", name: "a plan every day", dash: undefined },
  { key: "untouched", name: "the layout as it is", dash: "5 4" },
] as const;

/** The plan stands out; what it is compared with stays in the background. */
const COLOR = { planned: "var(--primary)", untouched: "var(--text-dim)" };

/** Round steps, at most five of them. */
const ticksTo = (top: number): number[] => {
  const step =
    [0.25, 0.5, 1, 2, 5, 10].find((size) => top / size <= 5) ?? top / 4;
  return Array.from(
    { length: Math.floor(top / step + 1e-9) + 1 },
    (_, i) => i * step
  );
};

const LineKey = ({ series }: { series: (typeof SERIES)[number] }) => (
  <svg aria-hidden="true" height={8} viewBox="0 0 18 8" width={18}>
    <line
      stroke={COLOR[series.key]}
      strokeDasharray={series.dash}
      strokeWidth={2}
      x1={0}
      x2={18}
      y1={4}
      y2={4}
    />
  </svg>
);

export const ForecastChart = ({ forecast }: { forecast: ResearchForecast }) => {
  const [hover, setHover] = useState<number | null>(null);
  const { days } = forecast;
  const length = lengthOf(forecast);
  const last = days.at(-1)!;
  const whole = last.untouched > 0 ? last.untouched : last.planned;
  const shares = days.map(({ planned, untouched }) => ({
    planned: planned / whole,
    untouched: untouched / whole,
  }));
  const top = 1.05 * Math.max(...shares.flatMap((day) => Object.values(day)));
  const x = (day: number) => PAD.left + (day / length) * PLOT_W;
  const y = (share: number) => PAD.top + (1 - share / top) * PLOT_H;
  const percent = (share: number) => `${Math.round(share * 100)}%`;
  const hovered = hover === null ? null : shares[hover]!;
  const every = Math.max(1, Math.round(length / 3));

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-text-dim">
        {SERIES.map((series) => (
          <span className="flex items-center gap-1.5" key={series.key}>
            <LineKey series={series} />
            {series.name}
          </span>
        ))}
      </div>
      <div className="relative">
        <svg className="block w-full" viewBox={`0 0 ${W} ${H}`}>
          <title>{`Research EXP in total over ${length} days: ${percent(shares.at(-1)!.planned)} with a plan every day, ${percent(shares.at(-1)!.untouched)} with the layout as it is`}</title>
          {ticksTo(top).map((tick) => (
            <g key={tick}>
              <line
                stroke="var(--border)"
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
              />
              <text
                dominantBaseline="middle"
                fill="var(--text-dim)"
                fontFamily="var(--font-mono)"
                fontSize={10}
                textAnchor="end"
                x={PAD.left - 5}
                y={y(tick)}
              >
                {percent(tick)}
              </text>
            </g>
          ))}
          {days.map((_, day) =>
            day % every === 0 ? (
              <text
                fill="var(--text-dim)"
                fontFamily="var(--font-mono)"
                fontSize={10}
                key={day}
                textAnchor={
                  day === 0 ? "start" : day === length ? "end" : "middle"
                }
                x={x(day)}
                y={H - 5}
              >
                {`day ${day}`}
              </text>
            ) : null
          )}
          {hover !== null && (
            <line
              stroke="var(--text-dim)"
              x1={x(hover)}
              x2={x(hover)}
              y1={PAD.top}
              y2={PAD.top + PLOT_H}
            />
          )}
          {[...SERIES].reverse().map(({ key, dash }) => (
            <path
              d={shares
                .map((day, i) => `${i === 0 ? "M" : "L"}${x(i)} ${y(day[key])}`)
                .join("")}
              data-curve={key}
              fill="none"
              key={key}
              stroke={COLOR[key]}
              strokeDasharray={dash}
              strokeLinejoin="round"
              strokeWidth={2}
            />
          ))}
          {hover !== null &&
            hovered !== null &&
            SERIES.map(({ key }) => (
              <circle
                cx={x(hover)}
                cy={y(hovered[key])}
                fill={COLOR[key]}
                key={key}
                r={4}
                stroke="var(--panel)"
                strokeWidth={2}
              />
            ))}
          {/* Hit targets: a full-height band a day. */}
          {days.map((_, day) => (
            <rect
              fill="transparent"
              height={PLOT_H}
              key={day}
              onMouseEnter={() => setHover(day)}
              onMouseLeave={() => setHover(null)}
              width={PLOT_W / length}
              x={x(day) - PLOT_W / length / 2}
              y={PAD.top}
            />
          ))}
        </svg>
        {hover !== null && hovered !== null && (
          <div
            className="pointer-events-none absolute top-1 z-10 rounded-[4px] border border-border bg-surface px-2 py-1.5 text-[10px] text-text-dim shadow-md"
            style={
              hover > length / 2
                ? { right: `${(1 - x(hover) / W) * 100 + 2}%` }
                : { left: `${(x(hover) / W) * 100 + 2}%` }
            }
          >
            <div>{`about day ${hover}, in total`}</div>
            {SERIES.map((series) => (
              <div className="flex items-center gap-1.5" key={series.key}>
                <LineKey series={series} />
                <b className="text-foreground">
                  {percent(hovered[series.key])}
                </b>
                {series.name}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="text-[10px] text-text-dim">
        {`Research EXP in total. 100% is what ${last.untouched > 0 ? "the layout as it is" : "a plan every day"} earns in ${length} days`}
      </div>
    </div>
  );
};
