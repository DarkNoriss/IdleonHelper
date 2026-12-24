// PROTOTYPE (#547), throwaway: the parts the variants share. Buttons only say what they would run.
import { type ReactNode, useState } from "react";
import { Alert } from "@/components/terminal/alert";
import { cn } from "@/lib/utils";
import { type Buy, CUT, CUTS, DOUBLERS, GAMES, type Later, OPPONENTS, PAST, type JobKey, num, pct, short, type Situation, span } from "./prototype-view";

export type Props = { s: Situation; switches: Record<JobKey, boolean>; onSwitch: (k: JobKey) => void; run: (what: string) => void };
export const DIM = "font-mono text-[11px] leading-[1.6] text-text-dim";
export const Btn = ({ label, onClick, blocked, main }: { label: string; onClick: () => void; blocked?: string; main?: boolean }) => (
  <button className={cn("rounded-[3px] border px-2.5 py-[5px] font-mono text-[10.5px] leading-none font-semibold whitespace-nowrap", blocked ? "border-border bg-surface text-text-muted opacity-60" : main ? "border-transparent bg-primary text-primary-ink hover:bg-primary-hover" : "border-border bg-surface text-foreground hover:bg-surface-hi")} disabled={Boolean(blocked)} onClick={onClick} title={blocked} type="button">▶ {label}</button>
);
export const AutoBtn = ({ s, run }: Pick<Props, "s" | "run">) => <Btn blocked={s.locked ? "not open yet" : undefined} label={s.auto ? "stop Minehead Auto" : "start Minehead Auto"} main onClick={() => run(s.auto ? "stop" : "auto")} />;
export const Toggle = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) => (
  <button aria-label={label} aria-pressed={on} className={cn("mt-0.5 h-[16px] w-[28px] shrink-0 rounded-full border p-px", on ? "border-primary bg-primary" : "border-border bg-surface")} onClick={onClick} title={`${label}: ${on ? "on" : "off"}`} type="button">
    <span className={cn("block h-[12px] w-[12px] rounded-full", on ? "ml-auto bg-primary-ink" : "bg-text-muted")} />
  </button>
);
export const Panel = ({ title, children, className }: { title?: string; children: ReactNode; className?: string }) => (
  <div className={cn("rounded-[5px] border border-border bg-panel p-3", className)}>{title && <div className="mb-2 font-mono text-[11px] text-foreground"><span className="text-primary">#</span> {title}</div>}{children}</div>
);
export const Fold = ({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) => (
  <details className="rounded-[5px] border border-border bg-panel" open={open}><summary className="cursor-pointer px-3 py-2 font-mono text-[11.5px] text-foreground">{title}</summary><div className="border-t border-border-soft px-3 py-2.5">{children}</div></details>
);
export const Notes = ({ s }: { s: Situation }) => s.notes.map((n) => <Alert className="mb-0" key={n.text} tone={n.tone}>{n.text}</Alert>);
export const Finish = ({ s, run }: Pick<Props, "s" | "run">) => s.finish && (
  <Alert className="mb-0 flex flex-wrap items-center gap-3" tone="warn"><span className="min-w-[260px] flex-1">{s.finish}</span><Btn label="finish this game" main onClick={() => run("finish: plays the unfinished game to its end, nothing else")} /></Alert>
);
/** Strength against the HP: how much of the Opponent one game beats 3 times in 10. */
export const HpBar = ({ s, tall }: { s: Situation; tall?: boolean }) => {
  const max = Math.max(s.hp, s.strengthAfter) * 1.05, at = (v: number) => `${(100 * v) / max}%`;
  return (
    <div className="font-mono text-[10px] text-text-dim">
      <div className={cn("relative overflow-hidden rounded-[3px] border border-border bg-surface", tall ? "h-7" : "h-4")}>
        <div className="absolute inset-y-0 left-0 bg-primary/60" style={{ width: at(s.strengthAfter) }} />
        <div className="absolute inset-y-0 left-0 bg-primary" style={{ width: at(s.strength) }} />
        <div className="absolute inset-y-0 w-[2px] bg-foreground" style={{ left: at(s.hp) }} />
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-3"><span><span className="text-primary">■</span> Strength {short(s.strength)}{s.strengthAfter > s.strength && ` → ${short(s.strengthAfter)} with the list`}: the HP one game beats 3 times in 10</span><span>│ HP {num(s.hp)}</span></div>
    </div>
  );
};
export const Buys = ({ s }: { s: Situation }) => {
  if (s.buys === null) return <div className={DIM}>planning…</div>;
  return (
    <div className={DIM}>
      {s.buys.length === 0 ? <p>Nothing to buy now.</p> : <ol>{s.buys.map((b: Buy, i) => <li className="flex gap-3" key={b.name}><span className="w-5 text-right text-amber">{i + 1}</span><span className="w-[160px] text-foreground">{b.name}</span><span className="w-[80px]">{b.from} → {b.to}</span><span>{short(b.cost)}</span></li>)}</ol>}
      <Wish s={s} />
    </div>
  );
};
export const Wish = ({ s }: { s: Situation }) => s.wish && (
  <div className="mt-2"><div>Saving up for <span className="text-foreground">{s.wish.name} {s.wish.to}</span>: {num(s.wish.missing)} Mine Currency short of {num(s.wish.cost)}, {span(s.wish.missing / 3119)}</div>
    <div className="mt-1 h-1.5 max-w-[360px] overflow-hidden rounded bg-surface"><div className="h-full bg-amber" style={{ width: `${100 * (1 - s.wish.missing / s.wish.cost)}%` }} /></div></div>
);
export const After = ({ list }: { list: Later[] }) => list.length > 0 && (
  <div className={DIM}><div className="text-text-muted">what comes after, as planned today; the days move with every Save</div>{list.map((b) => <div className="flex gap-3" key={b.name + b.from}><span className="w-[76px] shrink-0 whitespace-nowrap text-amber">{b.d === 0 ? "tomorrow" : `in ${b.d} days`}</span><span className="w-[160px] text-foreground">{b.name}</span><span className="w-[80px]">{b.from} → {b.to}</span><span>{short(b.cost)}</span></div>)}</div>
);
export const HandGuide = ({ s }: { s: Situation }) => (
  <div className={DIM}>
    <p>Reveal this many safe tiles, then ATTACK. Attack at once when the Hit shown beats the HP left.</p>
    <table className="my-2 text-center"><thead><tr><th className="pr-4 text-left whitespace-nowrap font-normal text-text-muted">HP left</th>{s.hand[0]!.cells.map((c) => <th className="w-[74px] font-normal text-text-muted" key={c.share}>{c.share === 1 ? "all" : pct(c.share)}</th>)}</tr></thead>
      <tbody>{s.hand.map((r) => <tr key={r.lives}><td className="pr-4 text-left whitespace-nowrap">{r.lives === 1 ? "last life" : `${r.lives} lives`}</td>{r.cells.map((c) => <td className="border border-border-soft py-0.5 text-[13px] text-foreground" key={c.share} style={{ background: `color-mix(in srgb, var(--primary) ${Math.min(45, c.stop * 2.4)}%, transparent)` }}>{c.stop}{c.gold && <span className="text-amber">*</span>}</td>)}</tr>)}</tbody></table>
    <p><span className="text-amber">*</span> open the Golden Tiles first. Elsewhere keep them for the end of the Turn.</p>
    <p>Use the button that shows a Depth Charge in the first Turn. While a Block is left, go on past the number.</p>
    <p className="text-text-muted">Made for this Opponent and these upgrades. In simulated games this way wins as often as the Script.</p>
  </div>
);
export const Doublers = () => (
  <div className={DIM}><p>You have none to place. When you get one, these gain most now:</p>
    <ol className="my-1">{DOUBLERS.slice(0, 5).map((d, i) => <li className="flex gap-3" key={d.i}><span className="w-5 text-right text-amber">{i + 1}</span><span className="w-[160px] text-foreground">{d.name}</span><span>x{d.x.toFixed(2)} Strength</span></li>)}</ol>
    <p className="text-text-muted">A Minehead Doubler can never be taken back, so the Script places none.</p></div>
);
export const Charges = ({ s }: { s: Situation }) => (
  <div className={DIM}><p>The next Opponent has {s.charges} Depth Charges on each Turn. One fewer would lift a game from {pct(s.pAfter)} to <span className="text-success">{pct(CUT.p)}</span>.</p>
    {CUTS.map((c) => <div key={c.name}><span className={c.has ? "text-success" : "text-warn"}>{c.has ? "✓ have" : "✗ missing"}</span> {c.name}{!c.has && ": its first level takes one away, 5 levels take three"}</div>)}</div>
);
export const ToYou = ({ s }: { s: Situation }) => <div className="grid gap-4 md:grid-cols-2"><Doublers /><Charges s={s} /></div>;
const Turns = ({ game }: { game: { won: boolean; turns: { stop: number; hit: number; left: number; lost: boolean; lives: number }[] } }) => (
  <table className="mt-1"><tbody>{game.turns.map((t, i) => <tr key={i}><td className="w-[60px] text-text-muted">Turn {i + 1}</td><td className="w-[130px]">stop at {t.stop} tiles</td><td className={cn("w-[170px]", t.lost ? "text-destructive" : "text-foreground")}>{t.lost ? `Depth Charge, ${t.lives} lives left` : `Hit ${num(t.hit)}`}</td><td>{t.left === 0 ? "beaten" : `${num(t.left)} HP left`}</td></tr>)}</tbody></table>
);
export const Past = () => {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className={DIM}>{PAST.map((c) => (
      <div key={c.at}><div className="text-foreground">{c.at} · {c.end}</div><div>{c.buys} levels for {short(c.spent)}, Strength {short(c.before)} → {short(c.after)}, 1 Opponent beaten</div>
        {c.games.map((g, i) => <div key={i}><button className="text-left hover:text-foreground" onClick={() => setOpen(open === i ? null : i)} type="button">{open === i ? "▾" : "▸"} #{g.n} {g.name}: <span className={g.won ? "text-success" : "text-warn"}>{g.won ? `won, ${g.lives} lives left` : `lost, ${num(g.left)} HP left`}</span> ({pct(g.p)} at START)</button>{open === i && <div className="pl-4"><div className="text-text-muted">Turns of a simulated game: the real ones were not kept</div><Turns game={g.won ? GAMES.won : GAMES.lost} /></div>}</div>)}
      </div>))}</div>
  );
};
export const Coming = ({ s }: { s: Situation }) => (
  <div className={DIM}>
    {s.auto && <div><span className="text-foreground">Minehead Auto looks again</span> {s.tries ? "after this Run, at the daily reset" : `at the reset, in ${span(s.hoursToReset)}`}</div>}
    <div><span className="text-foreground">3 new daily tries</span> in {span(s.hoursToReset)}; unused ones are lost</div>
    {s.wish && <div><span className="text-foreground">{s.wish.name} {s.wish.to}</span> can be paid in {span(s.wish.missing / 3119)}</div>}
    <div><span className="text-foreground">{OPPONENTS[s.beaten]!.name} falls</span>: {s.falls}</div>
    <div><span className="text-foreground">{OPPONENTS[s.beaten + 1]!.name} after it</span>: {s.beaten === 13 ? "0.1% a game today, so weeks to months of buying first" : "13% a game with the list bought"}</div>
  </div>
);
/** The chance that the Opponent has fallen, day by day. */
export const Curve = ({ s }: { s: Situation }) => {
  if (s.fallen.length < 3) return <div className={DIM}>{s.falls}</div>;
  const W = 360, H = 110, x = (d: number) => 30 + (d * (W - 40)) / (s.fallen.length - 1), y = (p: number) => H - 18 - p * (H - 28);
  return (
    <svg className="w-full max-w-[460px] font-mono" role="img" viewBox={`0 0 ${W} ${H}`}><title>Chance that the Opponent has fallen, by day</title>
      {[0, 0.5, 1].map((p) => <g key={p}><line stroke="var(--border)" x1={30} x2={W - 10} y1={y(p)} y2={y(p)} /><text fill="var(--text-muted)" fontSize="8" textAnchor="end" x={26} y={y(p) + 3}>{p * 100}%</text></g>)}
      <polyline fill="none" points={s.fallen.map((f) => `${x(f.d)},${y(f.p)}`).join(" ")} stroke="var(--primary)" strokeWidth="2" />
      {s.fallen.filter((f) => f.d % 2 === 0).map((f) => <text fill="var(--text-muted)" fontSize="8" key={f.d} textAnchor="middle" x={x(f.d)} y={H - 5}>{f.d === 0 ? "today" : `+${f.d}`}</text>)}
    </svg>
  );
};
export const Locked = ({ s }: { s: Situation }) => <Panel><div className="font-mono text-[14px] text-foreground">{s.headline}</div><div className={DIM}>{s.next}</div></Panel>;
