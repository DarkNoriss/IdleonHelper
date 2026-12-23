// PROTOTYPE (#373), throwaway: the two boards every variant can use.
import { cn } from "@/lib/utils";
import {
  at,
  data,
  LENS,
  type Lens,
  SHAPES,
  type Situation,
  square,
} from "./prototype-view";

export type Look = "now" | "plan" | "both";
const LETTER = ["G", "M", "K"];
const TONE = [
  "border-[#e07a5f] text-[#f0a48f]",
  "border-[#6fa8d6] text-[#9cc8ea]",
  "border-[#e0c05a] text-[#eed98f]",
];

/** One Lens; `state` says whether the plan keeps it, takes it away or brings it. */
const Chip = ({ t, state }: { t: number; state: "stay" | "go" | "come" }) => (
  <span
    className={cn(
      "inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full border px-[3px] text-[9px] leading-none font-bold",
      TONE[t],
      state === "go" && "border-dashed line-through opacity-45",
      state === "come" && "bg-primary/25 ring-1 ring-primary"
    )}
    title={`${LENS[t]}${state === "go" ? ": leaves" : state === "come" ? ": arrives" : ""}`}
  >
    {state === "come" ? "+" : ""}
    {LETTER[t]}
  </span>
);

const chips = (o: number, now: Lens[], plan: Lens[], look: Look) => {
  const count = (ls: Lens[], t: number) =>
    ls.filter((l) => l.o === o && l.t === t).length;
  return [0, 1, 2].flatMap((t) => {
    const a = count(now, t);
    const b = count(plan, t);
    const make = (n: number, state: "stay" | "go" | "come") =>
      Array.from({ length: Math.max(0, n) }, (_, k) => (
        <Chip key={`${t}${state}${k}`} state={state} t={t} />
      ));
    return look === "now"
      ? make(a, "stay")
      : look === "plan"
        ? make(b, "stay")
        : [
            ...make(Math.min(a, b), "stay"),
            ...make(a - b, "go"),
            ...make(b - a, "come"),
          ];
  });
};

export const ObservationBoard = ({
  s,
  look,
  picked,
  onPick,
}: {
  s: Situation;
  look: Look;
  picked?: number | null;
  onPick?: (o: number) => void;
}) => (
  <div className="grid grid-cols-8 gap-1 font-mono">
    {data.observations.slice(0, data.open).map((ob) => (
      <button
        className={cn(
          "flex h-[62px] min-w-0 flex-col rounded-[3px] border bg-panel-2 px-1 py-0.5 text-left",
          ob.found ? "border-border-soft" : "border-dashed border-warn/70",
          picked === ob.o && "border-primary",
          !onPick && "cursor-default"
        )}
        key={ob.o}
        onClick={() => onPick?.(ob.o)}
        title={
          ob.found
            ? `${ob.name}: Insight ${s.snap.ins[ob.o]}`
            : `${ob.name}: not found, needs a roll of ${ob.roll}`
        }
        type="button"
      >
        <span
          className={cn(
            "w-full truncate text-[8.5px]",
            ob.found ? "text-text-dim" : "text-warn"
          )}
        >
          {ob.name}
        </span>
        {ob.found ? (
          <>
            <span className="flex w-full items-center gap-1 text-[9px] text-text-dim">
              {s.snap.ins[ob.o]}
              <span className="h-[3px] flex-1 overflow-hidden rounded bg-border">
                <span
                  className="block h-full bg-info"
                  style={{ width: `${(s.snap.insPct[ob.o] ?? 0) * 100}%` }}
                />
              </span>
            </span>
            <span className="mt-auto flex flex-wrap gap-[2px]">
              {chips(ob.o, s.lensesNow, s.lensesPlan, look)}
            </span>
          </>
        ) : (
          <span className="m-auto text-[10px] text-warn">? {ob.roll}+</span>
        )}
      </button>
    ))}
  </div>
);

export const LensLegend = () => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-text-dim">
    {LENS.map((name, t) => (
      <span className="flex items-center gap-1" key={name}>
        <Chip state="stay" t={t} /> {name}
      </span>
    ))}
    <span className="flex items-center gap-1">
      <Chip state="go" t={1} /> leaves
    </span>
    <span className="flex items-center gap-1">
      <Chip state="come" t={1} /> arrives
    </span>
    <span>number and bar: Insight</span>
  </div>
);

const Outline = ({
  shape,
  dashed,
}: {
  shape: (typeof data.shapes)[number];
  dashed?: boolean;
}) => (
  <polygon
    fill={SHAPES[shape.s]!.color}
    fillOpacity={dashed ? 0.3 : 0.16}
    points={shape.poly!.map((p) => p.join(",")).join(" ")}
    pointerEvents="none"
    stroke={SHAPES[shape.s]!.color}
    strokeDasharray={dashed ? "4 3" : undefined}
    strokeWidth={1.6}
    transform={`translate(${shape.x} ${shape.y}) rotate(${shape.r} ${shape.w! / 2} ${shape.h! / 2})`}
  />
);

export const GridBoard = ({
  s,
  look,
  picked,
  onPick,
}: {
  s: Situation;
  look: Look;
  picked?: number | null;
  onPick?: (i: number) => void;
}) => {
  const changed = s.shapesPlan.filter(
    (p, k) => p.x !== data.shapes[k]!.x || p.y !== data.shapes[k]!.y
  );
  const steps = new Map<number, number[]>();
  for (const [n, b] of s.buys.entries()) {
    steps.set(b.i, [...(steps.get(b.i) ?? []), n + 1]);
  }
  return (
    <svg className="w-full font-mono" viewBox="130 38 340 318">
      <title>Research grid</title>
      {data.squares.map((q) => {
        const x = 15 + 30 * (q.i % 20);
        const y = 24 + 30 * Math.floor(q.i / 20);
        const next = steps.get(q.i);
        const lit = look !== "now" && next !== undefined;
        return (
          // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
          <g
            key={q.i}
            onClick={() => onPick?.(q.i)}
            style={{ cursor: onPick ? "pointer" : "default" }}
          >
            <title>{`${at(q.i)} ${q.name} ${q.lv}/${q.max}`}</title>
            <rect
              fill="var(--panel-2)"
              height={27}
              stroke={
                picked === q.i
                  ? "var(--primary)"
                  : q.owner >= 0
                    ? SHAPES[q.owner]!.color
                    : "var(--border)"
              }
              strokeWidth={picked === q.i ? 2 : 1}
              width={27}
              x={x}
              y={y}
            />
            <rect
              fill={q.exp ? "var(--primary-dim)" : "var(--text-muted)"}
              height={(25 * q.lv) / q.max}
              opacity={0.55}
              width={25}
              x={x + 1}
              y={y + 1 + 25 * (1 - q.lv / q.max)}
            />
            <text
              fill="var(--foreground)"
              fontSize={7.5}
              textAnchor="middle"
              x={x + 13.5}
              y={y + 10}
            >
              {at(q.i)}
            </text>
            <text
              fill="var(--text-dim)"
              fontSize={7}
              textAnchor="middle"
              x={x + 13.5}
              y={y + 22}
            >
              {q.lv}/{q.max}
            </text>
            {lit && (
              <>
                <rect
                  fill="none"
                  height={29}
                  stroke="var(--amber)"
                  strokeWidth={1.8}
                  width={29}
                  x={x - 1}
                  y={y - 1}
                />
                <circle cx={x + 25} cy={y + 2} fill="var(--amber)" r={6.5} />
                <text
                  fill="var(--primary-ink)"
                  fontSize={7}
                  fontWeight={700}
                  textAnchor="middle"
                  x={x + 25}
                  y={y + 4.5}
                >
                  {next[0]}
                </text>
              </>
            )}
          </g>
        );
      })}
      {(look === "plan" ? s.shapesPlan : data.shapes).map((p) => (
        <Outline key={p.s} shape={p} />
      ))}
      {look === "both" &&
        changed.map((p) => <Outline dashed key={p.s} shape={p} />)}
    </svg>
  );
};

export const GridLegend = () => (
  <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-text-dim">
    {SHAPES.map((p) => (
      <span key={p.name} style={{ color: p.color }}>
        {p.name} +{p.pct}%
      </span>
    ))}
    <span>
      <span className="text-primary-dim">■</span> EXP square
    </span>
    <span>
      <span className="text-amber">●</span> next buys, in order
    </span>
    <span>dashed: new place</span>
  </div>
);

export const SquareText = ({ i }: { i: number }) => {
  const q = square(i);
  return (
    <span>
      <b className="text-foreground">
        {at(i)} {q.name}
      </b>{" "}
      {q.lv}/{q.max}. {q.text}
    </span>
  );
};

/** EXP in total with the plan against the Lenses left alone, 30 days. */
export const Curve = ({ day }: { day: number | null }) => {
  const W = 300;
  const H = 90;
  const top = data.curve.at(-1)!.plan;
  const line = (key: "plan" | "kept") =>
    data.curve
      .map((c) => `${(c.d / 30) * W},${H - (c[key] / top) * (H - 6)}`)
      .join(" ");
  return (
    <svg className="w-full max-w-[420px] font-mono" viewBox="0 -4 300 108">
      <title>Research EXP in total over 30 days</title>
      <line stroke="var(--border)" x1={0} x2={W} y1={H} y2={H} />
      <polyline
        fill="none"
        points={line("kept")}
        stroke="var(--text-dim)"
        strokeDasharray="4 3"
        strokeWidth={1.5}
      />
      <polyline
        fill="none"
        points={line("plan")}
        stroke="var(--primary)"
        strokeWidth={2}
      />
      {day !== null && (
        <line
          stroke="var(--amber)"
          x1={(day / 30) * W}
          x2={(day / 30) * W}
          y1={0}
          y2={H}
        />
      )}
      <text fill="var(--text-dim)" fontSize={8} x={0} y={101}>
        day 0
      </text>
      <text fill="var(--text-dim)" fontSize={8} textAnchor="end" x={W} y={101}>
        day 30
      </text>
      <text fill="var(--primary)" fontSize={8} x={150} y={8}>
        with the plan
      </text>
      <text fill="var(--text-dim)" fontSize={8} x={60} y={48}>
        Lenses left alone
      </text>
    </svg>
  );
};
