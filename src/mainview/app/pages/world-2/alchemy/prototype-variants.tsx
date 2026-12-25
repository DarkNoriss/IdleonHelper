// PROTOTYPE (#648), throwaway: three layouts of the Alchemy page.
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/utils";
import { type Bubble, CAULDRONS, gain, num, pct, TONES } from "./prototype-model";
import { Attempts, Btn, Cauldrons, Coins, DIM, Goals, Head, Later, Liquids, Normal, Notes, Order, Panel, Past, Picks, Posts, Prisma, type Props, Toggle, ToYou, VialList } from "./prototype-parts";
import { JOBS, type JobKey } from "./prototype-view";

const inside = (q: Props): Record<JobKey, ReactNode> => ({
  posts: <Posts {...q} />, coins: <Coins {...q} />, prisma: <Prisma {...q} />,
  particles: <div className="flex flex-col gap-4">{q.x.planning ? <div className={DIM}>planning…</div> : <><Picks p={q.p} /><Goals {...q} /></>}<Order {...q} /></div>,
  cauldrons: <Cauldrons {...q} />, liquids: <Liquids {...q} />, vials: <VialList {...q} />, bubbles: <Normal {...q} />, attempts: <Attempts {...q} />,
});
const Bottom = (q: Props) => <div className="grid items-start gap-3 md:grid-cols-[1fr_1.6fr]"><Panel title="later"><Later {...q} /></Panel><Panel title="past Alchemy Cycles"><Past /></Panel></div>;

/** A row of one job. With nothing to do it is one line, and its reason stands beside it. */
const Row = ({ k, title, q, open, onOpen }: { k: JobKey; title: string; q: Props; open: boolean; onOpen: () => void }) => {
  const j = q.says[k], on = q.on[k], quiet = !j.due && !open;
  return (
    <section className="border-b border-border-soft last:border-b-0" data-job={k}>
      <div className={cn("flex items-start gap-3 px-3 font-mono", quiet ? "py-1.5" : "py-2.5")}>
        <Toggle label={`Let Alchemy Auto do this: ${title}`} on={on} onClick={() => q.onSwitch(k)} />
        <button aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-2 text-left" onClick={onOpen} type="button">
          <span className="w-3 shrink-0 text-[12px] text-text-muted">{open ? "▾" : "▸"}</span><span className={cn("w-[130px] shrink-0 text-[12px]", j.due ? "text-foreground" : "text-text-dim")}>{title}</span>
          {quiet ? <span className="min-w-0 flex-1 text-[11px] leading-[18px] text-text-dim">{j.now}<span className="opacity-80"> · {j.reason}</span></span>
            : <span className="min-w-0 flex-1"><span className="block text-[12px] text-foreground">{on ? j.now : `You do this: ${j.now}`}</span><span className="block text-[10.5px] leading-[1.5] text-text-dim">{j.reason}</span></span>}
        </button>
        {!quiet && <><div className="w-[104px] shrink-0 text-right text-[10.5px] text-text-dim">{j.gain && <><b className="text-success">{j.gain}</b><div>{j.gainNote}</div></>}</div>
          <div className="flex w-[124px] shrink-0 flex-col items-end gap-1 text-right text-[9.5px] text-text-muted"><Btn blocked={j.blocked} label="only this, once" onClick={() => q.run(`${k}: ${j.now}`)} />{j.blocked ?? j.warn}</div></>}
      </div>
      {open && <div className="border-t border-border-soft bg-panel-2/40 px-4 py-3">{inside(q)[k]}</div>}
    </section>
  );
};
export const VariantA = (q: Props) => {
  const [open, setOpen] = useState<JobKey | null>("particles");
  return <div className="flex flex-col gap-3"><Head {...q} /><Notes x={q.x} /><ToYou {...q} /><div className="overflow-hidden rounded-[5px] border border-border bg-panel">{JOBS.map(({ key, title }) => <Row k={key} key={key} onOpen={() => setOpen(open === key ? null : key)} open={open === key} q={q} title={title} />)}</div><Bottom {...q} /></div>;
};

/** The Bubble order is the page; everything else is a narrow list beside it. */
export const VariantB = (q: Props) => {
  const [open, setOpen] = useState<JobKey | null>(null), { says, on } = q, rest = JOBS.filter((j) => j.key !== "particles" && j.key !== "bubbles");
  return (
    <div className="flex flex-col gap-3"><Head {...q} /><Notes x={q.x} />
      <div className="grid items-start gap-3 lg:grid-cols-[1.75fr_1fr]">
        <Panel className="flex flex-col gap-4">
          {(["particles", "bubbles"] as const).map((k) => <div className="flex items-start gap-3 font-mono" key={k}><Toggle label={k} on={on[k]} onClick={() => q.onSwitch(k)} /><div className="min-w-0 flex-1"><div className="text-[12px] text-foreground">{JOBS.find((j) => j.key === k)!.title}: {says[k].now}</div><div className="text-[10.5px] text-text-dim">{says[k].reason}</div></div><Btn blocked={says[k].blocked} label="only this, once" onClick={() => q.run(k)} /></div>)}
          <Goals {...q} /><Order {...q} most={30} />
        </Panel>
        <div className="flex flex-col gap-3">
          <div className="overflow-hidden rounded-[5px] border border-border bg-panel">{rest.map(({ key, title }) => <section className="border-b border-border-soft px-3 py-2 font-mono last:border-b-0" key={key}><div className="flex items-start gap-2"><Toggle label={title} on={on[key]} onClick={() => q.onSwitch(key)} /><button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === key ? null : key)} type="button"><div className={cn("text-[11.5px]", says[key].due ? "text-foreground" : "text-text-dim")}>{open === key ? "▾" : "▸"} {title}</div><div className="text-[10.5px] text-text-dim">{says[key].now}</div></button>{says[key].due && <Btn label="once" onClick={() => q.run(key)} />}</div>{open === key && <div className="mt-2 overflow-x-auto border-t border-border-soft pt-2"><div className={DIM}>{says[key].reason}</div>{inside(q)[key]}</div>}</section>)}</div>
          <ToYou {...q} /><Panel title="later"><Later {...q} /></Panel><Panel title="past Alchemy Cycles"><Past /></Panel></div>
      </div>
    </div>
  );
};

/** The four cauldrons as in the game, coloured by how far each bubble is. */
const Cell = ({ b, picked, today, onClick }: { b: Bubble; picked: boolean; today: number; onClick: () => void }) => (
  <button aria-label={`${b.name}, level ${b.lv}`} className={cn("relative h-[30px] rounded-[3px] border font-mono text-[9.5px] text-foreground", picked ? "border-foreground" : today ? "border-success" : "border-border-soft")} onClick={onClick} style={{ background: b.share === null ? "var(--surface)" : `color-mix(in srgb, var(--primary) ${Math.round(100 * (1 - b.share) ** 0.6)}%, var(--panel-2))` }} title={`${b.name}, level ${num(b.lv)}`} type="button">{b.share === null ? "·" : pct(b.share)}{b.prisma && <span className="absolute top-0 right-0.5 text-[8px] text-info">◆</span>}{today > 0 && <span className="absolute bottom-0 left-0.5 text-[8px] text-success">+{today}</span>}</button>
);
export const VariantC = (q: Props) => {
  const { p, says, on, x } = q, [at, setAt] = useState<string | null>(null), [job, setJob] = useState<JobKey>("posts"), b = p.bubbles.find((o) => o.id === (at ?? p.picks[0]?.id)) ?? p.bubbles[0]!, k = p.picks.find((o) => o.id === b.id);
  return (
    <div className="flex flex-col gap-3"><Head {...q} /><Notes x={x} />
      <div className="grid gap-3 lg:grid-cols-4">{CAULDRONS.map((c, i) => <Panel className="flex flex-col gap-2 p-2.5" key={c}><div className={cn("font-mono text-[12px]", TONES[i])}>{c}</div><div className="grid grid-cols-5 gap-1">{[...p.bubbles].filter((o) => o.c === i).sort((m, n) => m.i - n.i).map((o) => <Cell b={o} key={o.id} onClick={() => setAt(o.id)} picked={o.id === b.id} today={x.planning ? 0 : (p.picks.find((z) => z.id === o.id)?.ups ?? 0)} />)}</div><div className={DIM}>{p.boosts[i]!.done ? "cauldron done" : p.boosts[i]!.what}</div></Panel>)}</div>
      <Panel className="flex flex-wrap items-center gap-x-6 gap-y-1 font-mono text-[11px] text-text-dim"><span className="text-[13px] text-foreground">{b.name}</span><span>level {num(b.lv)}</span><span>{b.share === null ? "no highest value" : `${pct(b.share)} of its highest value`}</span>{b.spot === "growth" && <span>number {p.bubbles.indexOf(b) + 1} in the Bubble order</span>}<span>one more gives {gain(b.oneMore)}</span>{k && <span className="text-success">{k.ups} Particle upgrades today: {gain(k.times)}</span>}{b.why && <span>{b.why}</span>}<span className="text-text-muted">colour: the brighter, the more is left to gain; · has no highest value; green edge: upgraded today; ◆ prisma</span></Panel>
      <div className="grid items-start gap-3 md:grid-cols-[260px_1fr]"><div className="overflow-hidden rounded-[5px] border border-border bg-panel">{JOBS.map(({ key, title }) => <button className={cn("flex w-full items-center gap-2 border-b border-border-soft px-3 py-1.5 text-left font-mono text-[11.5px] last:border-b-0", key === job ? "bg-surface-hi" : "hover:bg-surface")} key={key} onClick={() => setJob(key)} type="button"><span className={says[key].due ? "text-amber" : "text-text-muted"}>●</span><span className={cn("flex-1", says[key].due ? "text-foreground" : "text-text-dim")}>{title}</span><span className="text-[10px] text-text-muted">{on[key] ? (says[key].due ? "due" : "") : "you"}</span></button>)}</div>
        <Panel><div className="mb-3 flex items-start gap-3 font-mono"><Toggle label={job} on={on[job]} onClick={() => q.onSwitch(job)} /><div className="flex-1"><div className="text-[12px] text-foreground">{says[job].now}</div><div className="text-[10.5px] text-text-dim">{says[job].reason}</div></div><Btn blocked={says[job].blocked} label="only this, once" onClick={() => q.run(job)} /></div>{inside(q)[job]}</Panel></div>
      <ToYou {...q} /><Bottom {...q} />
    </div>
  );
};
