// PROTOTYPE (#478), throwaway: the board, the lists and the small parts the variants share. Buttons only say what they would run.
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/utils";
import {
  boosts,
  type Building,
  colPlace,
  data,
  type Job,
  type JobKey,
  num,
  place,
  SHAPE,
  type Situation,
  type Small,
  smallPct,
  span,
  times,
} from "./prototype-view";

export type Switches = Record<JobKey, boolean>;
export type Goal = "Auto" | "Flags first" | "build rate" | "EXP";
export type Look = "today" | "changes" | "after";
export type VariantProps = {
  s: Situation;
  switches: Switches;
  onSwitch: (key: JobKey, on: boolean) => void;
  goal: Goal;
  onGoal: (g: Goal) => void;
  run: (what: string) => void;
};

export const Btn = ({
  label,
  onClick,
  blocked,
  main,
}: {
  label: string;
  onClick: () => void;
  blocked?: string;
  main?: boolean;
}) => (
  <button
    className={cn(
      "rounded-[3px] border px-2.5 py-[5px] font-mono text-[10.5px] leading-none font-semibold whitespace-nowrap",
      blocked
        ? "border-border bg-surface text-text-muted opacity-60"
        : main
          ? "border-transparent bg-primary text-primary-ink hover:bg-primary-hover"
          : "border-border bg-surface text-foreground hover:bg-surface-hi"
    )}
    disabled={Boolean(blocked)}
    onClick={onClick}
    title={blocked}
    type="button"
  >
    ▶ {label}
  </button>
);
export const AutoBtn = ({ s, run }: Pick<VariantProps, "s" | "run">) => (
  <Btn
    label={s.auto ? "stop Construction Auto" : "start Construction Auto"}
    main
    onClick={() => run(s.auto ? "stop" : "auto")}
  />
);
export const Toggle = ({
  on,
  label,
  onClick,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
}) => (
  <button
    aria-label={label}
    aria-pressed={on}
    className={cn(
      "mt-0.5 h-[16px] w-[28px] shrink-0 rounded-full border p-px",
      on ? "border-primary bg-primary" : "border-border bg-surface"
    )}
    onClick={onClick}
    title={`${label}: ${on ? "on" : "off"}`}
    type="button"
  >
    <span
      className={cn(
        "block h-[12px] w-[12px] rounded-full",
        on ? "ml-auto bg-primary-ink" : "bg-text-muted"
      )}
    />
  </button>
);
const Pills = <T extends string>({
  all,
  value,
  onPick,
  off,
  label,
}: {
  all: readonly T[];
  value: T;
  onPick: (v: T) => void;
  off?: (v: T) => boolean;
  label: string;
}) => (
  <fieldset
    aria-label={label}
    className="flex items-center gap-1 font-mono text-[11px]"
  >
    {all.map((v) => (
      <button
        aria-pressed={v === value}
        className={cn(
          "rounded-[3px] border border-border-soft px-2 py-0.5 text-text-dim disabled:opacity-40",
          v === value
            ? "border-primary-dim text-primary"
            : "enabled:hover:text-foreground"
        )}
        disabled={off?.(v)}
        key={v}
        onClick={() => onPick(v)}
        type="button"
      >
        {v}
      </button>
    ))}
  </fieldset>
);
export const GoalPick = ({
  goal,
  onGoal,
}: Pick<VariantProps, "goal" | "onGoal">) => (
  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-text-dim">
    Cog board goal{" "}
    <Pills
      all={["Auto", "Flags first", "build rate", "EXP"] as const}
      label="Cog board goal"
      onPick={onGoal}
      value={goal}
    />
  </div>
);
export const Notes = ({ s }: { s: Situation }) => (
  <ul className="flex flex-col gap-1 font-mono text-[11px] leading-[1.5]">
    {s.notes.map((n) => (
      <li
        className={cn(
          "border-l-2 pl-2",
          n.tone === "warn"
            ? "border-warn text-warn"
            : "border-info text-text-dim"
        )}
        key={n.text}
      >
        {n.text}
      </li>
    ))}
  </ul>
);
export const words = (j: Job, on: boolean) =>
  (j.pending ? `${j.title}: planning…` : j.decision) +
  (on ? "" : " (you do this)");

const RATE = [
  ["build", "build rate", "text-amber"],
  ["exp", "Construction EXP", "text-info"],
  ["flaggy", "Flaggy rate", "text-success"],
] as const;
export const RateTiles = ({ s, slim }: { s: Situation; slim?: boolean }) => (
  <div
    className={cn("grid gap-2 font-mono", slim ? "grid-cols-1" : "grid-cols-3")}
  >
    {RATE.map(([k, name, tone]) => {
      const now = s.rates[k],
        after = s.ratesAfter?.[k],
        f = after ? after / now : 1;
      return (
        <div
          className="rounded-[4px] border border-border-soft bg-panel-2 px-2.5 py-1.5"
          key={k}
        >
          <div className="text-[10px] text-text-dim">{name}, per hour</div>
          <div className="flex items-baseline gap-2">
            <b className={cn("text-[15px]", tone)}>{num(now)}</b>
            {after && Math.abs(f - 1) > 0.001 && (
              <span className="text-[11px] text-text-dim">
                to {num(after)}{" "}
                <b className={f >= 1 ? "text-success" : "text-warn"}>
                  {times(f)}
                </b>
              </span>
            )}
            {s.planning && (
              <span className="text-[10.5px] text-text-muted">planning…</span>
            )}
          </div>
        </div>
      );
    })}
  </div>
);

const LOOK: Record<string, string> = {
  player: "border-primary bg-primary/25 text-primary",
  jewel: "border-info/60 bg-info/10",
  ulti: "border-border bg-surface",
  superb: "border-border bg-surface",
  decent: "border-border bg-surface",
  nooby: "border-border bg-surface",
  yang: "border-amber/70 bg-amber/15",
  excogia: "border-[#b58adf]/70 bg-[#b58adf]/15",
};
const Glyph = ({ id }: { id: number }) => {
  const c = data.cogs[id]!;
  if (c.kind === "player")
    return <span className="text-[11px] font-bold">C{c.name.slice(10)}</span>;
  if (!c.h)
    return (
      <span className="text-[9px] text-text-muted">
        {c.d ? `+${c.d}` : "·"}
      </span>
    );
  const [n, tone] = c.g
    ? [c.g, "text-success"]
    : c.e >= c.f
      ? [c.e, "text-amber"]
      : [c.f, "text-info"];
  return (
    <>
      <span className="text-[12px] leading-none text-text-dim">
        {SHAPE[c.h]![0]}
      </span>
      <span className={cn("text-[9.5px] leading-none font-bold", tone)}>
        {Math.round(n)}
      </span>
    </>
  );
};
const SMALL: Record<string, string> = {
  build: "text-amber",
  exp: "text-info",
  flaggy: "text-success",
};
type Spot = { p: number } | { k: number };

const CogWords = ({
  s,
  sel,
  cells,
  col,
}: {
  s: Situation;
  sel: Spot | null;
  cells: number[];
  col: Small[];
}) => {
  if (!sel)
    return (
      <>
        Point at a Cog: what it does, and which places it boosts. A click keeps
        it.
      </>
    );
  if ("k" in sel) {
    const c = col[sel.k],
      fl = s.flags.find((f) => f.place === colPlace(sel.k));
    if (s.colLocked[sel.k])
      return (
        <>
          <b className="text-foreground">Locked place, {colPlace(sel.k)}.</b>{" "}
          {fl
            ? `${Math.floor(fl.done * 100)}% of ${num(fl.price)}. ${fl.flagged ? `Open in ${span(fl.days)}, ${span(fl.daysAfter || fl.days)} with the planned board` : "No Flag stands here yet"}.`
            : "Takes a Small cog once a Flag has filled it."}
        </>
      );
    return c ? (
      <>
        <b className="text-foreground">Small cog, tier {c.tier}.</b> Adds{" "}
        {smallPct(c).toLocaleString("en-US")}% to the{" "}
        {c.kind === "exp"
          ? "Construction EXP"
          : c.kind === "build"
            ? "build rate"
            : "Flaggy rate"}{" "}
        of the whole board. Its place in the columns does not matter.
      </>
    ) : (
      <>An empty place for a Small cog.</>
    );
  }
  const c = data.cogs[cells[sel.p]!];
  if (s.boardLocked.has(sel.p)) {
    const fl = s.flags.find((f) => f.place === place(sel.p));
    return (
      <>
        <b className="text-foreground">Locked place, {place(sel.p)}.</b>{" "}
        {fl ? `${Math.floor(fl.done * 100)}% filled. ` : ""}
        {s.boardFlags.has(sel.p)
          ? "A Flag stands here."
          : "No Flag stands here yet."}
      </>
    );
  }
  if (!c) return <>An empty place, {place(sel.p)}.</>;
  if (c.kind === "player") {
    let e = 0,
      f = 0,
      g = 0;
    cells.forEach((o, p) => {
      const x = data.cogs[o];
      if (x && boosts(x.h, p, sel.p)) {
        e += x.e;
        f += x.f;
        g += x.g;
      }
    });
    return (
      <>
        <b className="text-foreground">{c.name}, a Player cog.</b> The only kind
        that makes much: {num(c.a)} build rate and {num(c.c)} Flaggy rate of its
        own, and it earns Construction EXP. The Cogs around it add{" "}
        {Math.round(e)}% build rate, {Math.round(f)}% EXP and {Math.round(g)}%
        Flaggy rate here.
      </>
    );
  }
  const hit = cells.filter(
    (o, q) => data.cogs[o]?.kind === "player" && boosts(c.h, sel.p, q)
  ).length;
  const what = [
    c.e && `the build rate by ${c.e}%`,
    c.f && `the EXP by ${c.f}%`,
    c.g && `the Flaggy rate by ${c.g}%`,
  ]
    .filter(Boolean)
    .join(" and ");
  return (
    <>
      <b className="text-foreground">
        {c.name}, {place(sel.p)}.
      </b>{" "}
      {c.h && what
        ? `Raises ${what} for ${SHAPE[c.h]![1]}. `
        : "Boosts no other Cog. "}
      {c.d ? `Adds ${c.d}% to everybody's Construction EXP. ` : ""}
      {c.h ? (
        hit ? (
          `It reaches ${hit} character${hit > 1 ? "s" : ""}.`
        ) : (
          <span className="text-warn">
            It reaches no character, so its boost does nothing here.
          </span>
        )
      ) : (
        ""
      )}
    </>
  );
};

/** The Cog board with both Side columns, as in the game, and what a Cog does. */
export const Board = ({
  s,
  look,
  big,
}: {
  s: Situation;
  look: Look;
  big?: boolean;
}) => {
  const [hover, setHover] = useState<Spot | null>(null),
    [kept, setKept] = useState<Spot | null>(null);
  const same = s.now === s.after && s.colNow === s.colAfter; // nothing to change: nothing fades
  const shown = s.planning || same ? "today" : look,
    sel = hover ?? kept;
  const cells = shown === "today" ? s.now : s.after,
    col = shown === "today" ? s.colNow : s.colAfter;
  const h = big ? "h-[46px]" : "h-[36px]",
    cog = sel && "p" in sel ? data.cogs[cells[sel.p]!] : undefined;
  const side = (from: number) => (
    <div
      className={cn(
        "grid shrink-0 grid-rows-12 gap-[2px]",
        big ? "w-[44px]" : "w-[36px]"
      )}
    >
      {Array.from({ length: 12 }, (_, n) => from + n).map((k) => {
        const c = col[k],
          moved =
            shown === "changes" &&
            JSON.stringify(s.colNow[k]) !== JSON.stringify(s.colAfter[k]),
          fl = s.colFlags.has(k);
        return (
          <button
            className={cn(
              "flex min-h-0 items-center justify-center rounded-[2px] border font-mono text-[10px] font-bold",
              s.colLocked[k]
                ? "border-dashed border-border bg-background text-text-muted"
                : "border-border bg-surface",
              c && SMALL[c.kind],
              moved && "ring-1 ring-primary",
              shown === "changes" && !moved && "opacity-45"
            )}
            key={k}
            onClick={() => setKept({ k })}
            onMouseEnter={() => setHover({ k })}
            onMouseLeave={() => setHover(null)}
            type="button"
          >
            {s.colLocked[k] ? (fl ? "⚑" : "") : c ? `T${c.tier}` : "·"}
          </button>
        );
      })}
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        {side(0)}
        <div className="grid flex-1 grid-cols-12 gap-[2px]">
          {cells.map((id, p) => {
            const locked = s.boardLocked.has(p),
              moved = shown === "changes" && s.now[p] !== s.after[p],
              lit = cog?.h && sel && "p" in sel && boosts(cog.h, sel.p, p),
              me = sel && "p" in sel && sel.p === p;
            return (
              <button
                className={cn(
                  "flex min-w-0 items-center justify-center gap-[3px] rounded-[2px] border font-mono",
                  h,
                  locked
                    ? "border-dashed border-border bg-background text-success"
                    : id < 0
                      ? "border-border-soft bg-panel-2"
                      : LOOK[data.cogs[id]!.kind],
                  shown === "changes" && !moved && !me && "opacity-35",
                  moved && "ring-1 ring-primary",
                  lit && "bg-foreground/20 opacity-100",
                  me && "opacity-100 outline-2 outline-foreground"
                )}
                key={p}
                onClick={() => setKept({ p })}
                onMouseEnter={() => setHover({ p })}
                onMouseLeave={() => setHover(null)}
                type="button"
              >
                {locked ? (
                  s.boardFlags.has(p) ? (
                    "⚑"
                  ) : (
                    <span className="text-[9px] text-text-muted">lock</span>
                  )
                ) : (
                  id >= 0 && <Glyph id={id} />
                )}
              </button>
            );
          })}
        </div>
        {side(12)}
      </div>
      <p className="min-h-[34px] rounded-[3px] border border-border-soft bg-panel-2 px-2 py-1.5 font-mono text-[11px] leading-[1.5] text-text-dim">
        <CogWords cells={cells} col={col} s={s} sel={sel} />
      </p>
      <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-text-dim">
        <span>
          <b className="text-primary">C1</b> character
        </span>
        <span>arrow: the shape it boosts</span>
        <span>
          <b className="text-amber">31</b> build rate %
        </span>
        <span>
          <b className="text-info">31</b> EXP %
        </span>
        <span>
          <b className="text-success">31</b> Flaggy rate %
        </span>
        <span>+60: only EXP for all</span>
        <span>T7: Small cog, tier 7</span>
        <span>⚑ Flag</span>
        {shown === "changes" && (
          <span className="text-primary">ringed: another Cog than today</span>
        )}
      </div>
    </div>
  );
};
export const LookPick = ({
  s,
  look,
  onLook,
}: {
  s: Situation;
  look: Look;
  onLook: (l: Look) => void;
}) => (
  <Pills
    all={["today", "changes", "after"] as const}
    label="Layout shown"
    off={(v) => (s.planning || s.now === s.after) && v !== "today"}
    onPick={onLook}
    value={s.planning || s.now === s.after ? "today" : look}
  />
);

export const BoardWhy = ({ s }: { s: Situation }) => {
  if (s.planning)
    return (
      <p className="font-mono text-[11px] text-text-dim">
        The board is as the Save shows it. The plan takes about 5 seconds.
      </p>
    );
  if (s.key !== "due" && s.key !== "wrong") return null;
  const f = (r: { build: number; exp: number; flaggy: number }) =>
    `build rate ${times(r.build)}, EXP ${times(r.exp)}, Flaggy rate ${times(r.flaggy)}`;
  return (
    <div className="font-mono text-[11px] leading-[1.6] text-text-dim">
      <div>
        Side columns, {data.colDrags} drags: {f(data.colOnly)}.
      </div>
      <div>
        Board, {data.drags} drags: {f(data.boardOnly)}.
      </div>
      <div>
        Goal: Flaggy rate counts 4, EXP 1, build rate 1, while a Cog slot is
        locked.
      </div>
    </div>
  );
};
export const Flags = ({ s }: { s: Situation }) => (
  <table className="w-full font-mono text-[11px] text-text-dim">
    <thead>
      <tr className="text-left text-[10px] text-text-muted">
        <th className="font-normal">locked place</th>
        <th className="font-normal">price</th>
        <th className="font-normal">filled</th>
        <th className="font-normal">opens in</th>
        {s.key === "due" && <th className="font-normal">with the plan</th>}
      </tr>
    </thead>
    <tbody>
      {s.flags.map((f, n) => (
        <tr className="border-t border-border-soft" key={f.place}>
          <td className="py-1 text-foreground">
            <span
              className={cn(
                "mr-1 inline-block w-3",
                f.flagged ? "text-success" : "text-text-muted"
              )}
            >
              {f.flagged ? "⚑" : "·"}
            </span>
            {f.place}
            {n === s.flags.length - 1 && s.key !== "young" && (
              <span className="text-text-muted"> (the last)</span>
            )}
          </td>
          <td>{num(f.price)}</td>
          <td className={f.done >= 1 ? "text-warn" : ""}>
            {f.done >= 1
              ? "full"
              : `${(f.done * 100).toFixed(f.done && f.done < 0.1 ? 1 : 0)}%`}
          </td>
          <td>{f.done >= 1 ? "now" : span(f.days)}</td>
          {s.key === "due" && (
            <td className="text-success">{span(f.daysAfter)}</td>
          )}
        </tr>
      ))}
    </tbody>
  </table>
);

const state = (b: Building) =>
  (b.full
    ? ["full", "text-warn"]
    : b.unpaid
      ? [
          `built, not paid: salt ${b.salt}, ${b.cost} needed, ${b.have} there`,
          "text-warn",
        ]
      : b.slot >= 0
        ? [`full in ${span(b.hours / 24)}`, "text-text-dim"]
        : ["waits for a Build slot", "text-text-dim"]) as [string, string];
export const Slots = ({ s }: { s: Situation }) => (
  <div className="grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-1.5 font-mono">
    {s.slots.map((i, n) => {
      const b = s.buildings.find((x) => x.i === i && x.slot >= 0);
      return (
        <div
          className={cn(
            "flex h-[70px] flex-col rounded-[3px] border px-1.5 py-1 text-[10px]",
            n < s.trimmed
              ? "border-amber/70 bg-amber/10"
              : "border-border bg-panel-2",
            b?.full && "border-warn"
          )}
          key={n}
        >
          <span className="text-[9px] text-text-muted">
            {n + 1}
            {n < s.trimmed && <span className="text-amber"> trimmed x26</span>}
          </span>
          {b ? (
            <>
              <span className="truncate text-foreground" title={b.name}>
                {b.name}
              </span>
              <span className="mt-auto h-[4px] overflow-hidden rounded bg-border">
                <span
                  className={cn(
                    "block h-full",
                    b.full ? "bg-warn" : "bg-amber"
                  )}
                  style={{ width: `${b.progress * 100}%` }}
                />
              </span>
              <span className={state(b)[1]}>{state(b)[0]}</span>
            </>
          ) : (
            <span className="m-auto text-text-muted">empty</span>
          )}
        </div>
      );
    })}
  </div>
);
export const Buildings = ({ s }: { s: Situation }) => (
  <div className="flex flex-col gap-2">
    <Slots s={s} />
    <table className="w-full font-mono text-[11px] text-text-dim">
      <thead>
        <tr className="text-left text-[10px] text-text-muted">
          <th className="font-normal">Building order</th>
          <th className="font-normal">level</th>
          <th className="font-normal">state</th>
          <th className="font-normal">next level takes, trimmed</th>
        </tr>
      </thead>
      <tbody>
        {[...s.buildings]
          .sort(
            (a, b) => Number(a.unpaid) - Number(b.unpaid) || a.hours - b.hours
          )
          .map((b, n) => (
            <tr className="border-t border-border-soft" key={b.i}>
              <td className="py-1 text-foreground">
                <span className="inline-block w-5 text-amber">
                  {b.unpaid ? "" : n + 1}
                </span>
                {b.name}
              </td>
              <td>
                {b.level} of {b.cap}
              </td>
              <td className={state(b)[1]}>{state(b)[0]}</td>
              <td>{span(b.hours / 24)}</td>
            </tr>
          ))}
      </tbody>
    </table>
    {s.key !== "young" && (
      <p className="font-mono text-[10.5px] text-text-muted">
        The other 17 Buildings are at their highest level.
      </p>
    )}
  </div>
);
export const Surplus = ({ s }: { s: Situation }) =>
  s.surplus.length === 0 ? (
    <p className="font-mono text-[11px] text-text-dim">
      No Surplus Cogs known.
    </p>
  ) : (
    <div className="flex flex-col gap-2 font-mono text-[11px] text-text-dim">
      <p>
        These go, and cannot be had back. A Cog that changed since the Save is
        left alone.
      </p>
      <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3 lg:grid-cols-4">
        {s.surplus.map((i) => {
          const c = data.cogs[i]!;
          return (
            <span
              className="flex justify-between border-b border-border-soft py-0.5"
              key={i}
            >
              <span className="text-foreground">{c.name}</span>
              <span>
                EXP +{c.d}%
                {c.h ? ` ${SHAPE[c.h]![0]}${c.e || c.f || c.g || c.j}` : ""}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
export const Makers = ({ s }: { s: Situation }) => (
  <div className="flex flex-wrap gap-2 font-mono text-[11px] text-text-dim">
    {s.makers.map((x) => (
      <span
        className="rounded-[3px] border border-border-soft bg-panel-2 px-2 py-1"
        key={x.name}
      >
        <b className="text-foreground">{x.waiting}</b> {x.name} wait
      </span>
    ))}
    <span
      className={cn(
        "rounded-[3px] border bg-panel-2 px-2 py-1",
        s.jewels ? "border-info" : "border-border-soft"
      )}
    >
      <b className="text-info">
        {s.key === "young" ? "none" : `${s.jewels} of 5`}
      </b>{" "}
      Jewel Cogs left today
    </span>
    <span
      className={cn(
        "rounded-[3px] border bg-panel-2 px-2 py-1",
        s.free <= 8 ? "border-warn" : "border-border-soft"
      )}
    >
      <b className="text-foreground">{s.free}</b> spare places free, 8 kept
    </span>
  </div>
);
const KINDS: [string, string, string][] = [
  [
    "Player cog",
    "A character. Nearly all build rate and Flaggy rate, and all EXP",
    "you",
  ],
  [
    "Nooby, Decent, Superb, Ulti",
    "Mostly a small EXP % for all. 1 in 10 also boosts a shape: build rate, EXP, Flaggy rate or a Flag",
    "the four makers",
  ],
  [
    "Jewel Cog",
    "Boosts its row or column, 30 to 155% build rate or EXP. Never the Flaggy rate",
    "5 a day, from the Ulti maker",
  ],
  [
    "Yang Cog",
    "Boosts the 12 places around it: 167% build rate and 207% EXP",
    "gem shop",
  ],
  [
    "Excogia",
    "Four pieces in a square boost the whole board: 5% build rate, 80% EXP. Apart they do nothing",
    "gem shop",
  ],
  [
    "Small cog",
    "Side columns only. Raises one rate of the whole board",
    "2 a day, into a free spare place",
  ],
];
export const Kinds = () => (
  <details className="rounded-[5px] border border-border bg-panel px-3 py-2 font-mono text-[11px] text-text-dim">
    <summary className="cursor-pointer text-foreground">
      What does each kind of Cog do?
    </summary>
    <table className="mt-2 w-full">
      <tbody>
        {KINDS.map(([a, b, c]) => (
          <tr className="border-t border-border-soft align-top" key={a}>
            <td className="py-1 pr-3 text-foreground">{a}</td>
            <td className="pr-3">{b}</td>
            <td>{c}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </details>
);
export const Panel = ({
  title,
  right,
  children,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) => (
  <section className="rounded-[5px] border border-border bg-panel">
    <header className="flex items-center justify-between border-b border-border-soft px-3 py-1.5 font-mono text-[11px] text-text-dim">
      <b className="text-foreground">{title}</b>
      {right}
    </header>
    <div className="p-3">{children}</div>
  </section>
);
