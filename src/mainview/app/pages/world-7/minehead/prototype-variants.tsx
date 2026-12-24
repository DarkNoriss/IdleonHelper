// PROTOTYPE (#547), throwaway: three layouts of the Minehead page, and the dashboard.
import { type ReactNode, useState } from "react";
import { Block } from "@/components/terminal/block";
import { PageHead } from "@/components/terminal/page-head";
import { QuickTile } from "@/components/terminal/quick-tile";
import { Stat } from "@/components/terminal/stat";
import { cn } from "@/lib/utils";
import { After, AutoBtn, Btn, Buys, Charges, Coming, Curve, DIM, Doublers, Finish, Fold, HandGuide, HpBar, Locked, Notes, Panel, Past, type Props, Toggle, ToYou } from "./prototype-parts";
import { type JobKey, num, OPPONENTS, pct, short, type Situation, span } from "./prototype-view";

const JOBS: { key: JobKey; label: string }[] = [{ key: "buy", label: "Let Minehead Auto buy Minehead upgrades" }, { key: "play", label: "Let Minehead Auto play the daily tries" }];
const Next = ({ s, big }: { s: Situation; big?: boolean }) => {
  const o = OPPONENTS[s.beaten]!;
  return (
    <div className="font-mono"><div className="text-[10px] text-text-muted">next Opponent, {o.n} of 32</div><div className={cn("text-foreground", big ? "text-[26px]" : "text-[16px]")}>{o.name}</div>
      <div className="text-[11px] text-text-dim">{num(s.hp)} HP · {s.charges} Depth Charges · gives <span className="text-amber">{o.reward}</span></div></div>
  );
};
const today = (s: Situation) => (s.tries ? 1 - (1 - s.pAfter) ** s.tries : 0);
const Numbers = ({ s }: { s: Situation }) => (
  <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
    <Stat label="beat it today" tone="var(--success)" value={s.tries ? pct(today(s)) : "no try left"} />
    <Stat label="one game" value={s.pAfter > s.p * 1.5 ? `${pct(s.p)} → ${pct(s.pAfter)}` : pct(s.pAfter)} />
    <Stat label="tries left" value={`${s.tries} of 3`} />
    <Stat label="mine currency" value={`${short(s.currency)}, +${short(3119)}/h`} />
  </div>
);
const Job = ({ s, k, label, open, onOpen, switches, onSwitch, run, children }: Props & { k: JobKey; label: string; open: boolean; onOpen: () => void; children: ReactNode }) => {
  const j = s.jobs[k], on = switches[k];
  return (
    <section className="border-b border-border-soft last:border-b-0">
      <div className="flex items-start gap-3 px-3 py-2.5 font-mono">
        <Toggle label={label} on={on} onClick={() => onSwitch(k)} />
        <button className={cn("min-w-0 flex-1 text-left", (!j.due || !on) && "opacity-60")} onClick={onOpen} type="button">
          <div className="text-[12px] text-foreground"><span className="mr-1 inline-block w-3 text-text-muted">{open ? "▾" : "▸"}</span>{on ? j.now : `You do this: ${j.now}`}</div>
          <div className="pl-4 text-[10.5px] leading-[1.5] text-text-dim">{j.reason}</div>
        </button>
        <div className="w-[110px] shrink-0 text-right text-[10.5px] text-text-dim">{j.gain && <><b className="text-success">{j.gain}</b><div>{j.gainNote}</div></>}</div>
        <div className="flex w-[130px] shrink-0 flex-col items-end gap-1 text-right text-[9.5px] text-text-muted"><Btn blocked={j.blocked} label="only this, once" onClick={() => run(`${k}: ${j.button}`)} />{j.blocked ?? j.warn}</div>
      </div>
      {open && <div className="flex flex-col gap-3 border-t border-border-soft bg-panel-2/40 px-4 py-3">{children}</div>}
    </section>
  );
};

export const VariantA = (p: Props) => {
  const { s, run } = p, [open, setOpen] = useState<JobKey | null>("buy");
  if (s.locked) return <Locked s={s} />;
  const inside: Record<JobKey, ReactNode> = { buy: <><Buys s={s} /><After list={s.later} /></>, play: <><div className="font-mono text-[11px] text-foreground">Play by hand: when to attack</div><HandGuide s={s} /></> };
  return (
    <div className="flex flex-col gap-3">
      <Panel className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3 font-mono"><div><div className="text-[14px] text-foreground">{s.headline}</div><div className="text-[11px] text-text-dim">{s.next}</div></div><AutoBtn run={run} s={s} /></div>
        <div className="grid items-end gap-3 md:grid-cols-[1fr_1.2fr]"><Next s={s} /><HpBar s={s} /></div>
        <Numbers s={s} />
      </Panel>
      <Finish run={run} s={s} /><Notes s={s} />
      <div className="overflow-hidden rounded-[5px] border border-border bg-panel">{JOBS.map(({ key, label }) => <Job {...p} k={key} key={key} label={label} onOpen={() => setOpen(open === key ? null : key)} open={open === key}>{inside[key]}</Job>)}</div>
      <Fold title="Left to you: Minehead Doublers and fewer Depth Charges"><ToYou s={s} /></Fold>
      <div className="grid items-start gap-3 md:grid-cols-2"><Panel title="later"><Coming s={s} /></Panel><Panel title="past Minehead Cycles"><Past /></Panel></div>
    </div>
  );
};

export const VariantB = ({ s, run, switches, onSwitch }: Props) => {
  if (s.locked) return <Locked s={s} />;
  return (
    <div className="flex flex-col gap-3">
      <Panel className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-end justify-between gap-4"><Next big s={s} /><div className="text-right font-mono"><div className="text-[34px] leading-none text-success">{s.tries ? pct(today(s)) : "no try"}</div><div className="mt-1 text-[11px] text-text-dim">{s.tries ? `to beat it today: ${s.tries} tries at ${pct(s.pAfter)}` : `left; ${pct(s.p)} a game tomorrow`}</div></div></div>
        <HpBar s={s} tall />
        <div className="flex flex-wrap items-center justify-between gap-2"><span className={DIM}>{s.headline}. {s.next}</span><AutoBtn run={run} s={s} /></div>
      </Panel>
      <Finish run={run} s={s} /><Notes s={s} />
      <div className="grid items-start gap-3 lg:grid-cols-3">
        <Panel title="to get stronger"><div className="mb-2 flex items-center gap-2"><Toggle label={JOBS[0]!.label} on={switches.buy} onClick={() => onSwitch("buy")} /><Btn blocked={s.jobs.buy.blocked} label="buy this list" onClick={() => run("buy")} /></div><Buys s={s} /><div className="mt-3"><After list={s.later.slice(0, 5)} /></div></Panel>
        <Panel title="to play"><div className="mb-2 flex items-center gap-2"><Toggle label={JOBS[1]!.label} on={switches.play} onClick={() => onSwitch("play")} /><Btn blocked={s.jobs.play.blocked} label="play the tries" onClick={() => run("play")} /></div><HandGuide s={s} /></Panel>
        <Panel title="when it falls"><Curve s={s} /><div className={DIM}>{s.falls}</div></Panel>
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-3"><Panel title="Minehead Doublers"><Doublers /></Panel><Panel title="fewer Depth Charges"><Charges s={s} /></Panel><Panel title="past Minehead Cycles"><Past /></Panel></div>
    </div>
  );
};

export const VariantC = ({ s, run, switches, onSwitch }: Props) => {
  const [at, setAt] = useState(s.beaten), o = OPPONENTS[at]!;
  if (s.locked) return <Locked s={s} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono"><div><div className="text-[14px] text-foreground">{s.headline}</div><div className="text-[11px] text-text-dim">{s.next}</div></div><AutoBtn run={run} s={s} /></div>
      <Finish run={run} s={s} /><Notes s={s} />
      <div className="grid items-start gap-3 md:grid-cols-[270px_1fr]">
        <Panel className="max-h-[720px] overflow-y-auto p-0">{OPPONENTS.map((x, i) => (
          <button className={cn("flex w-full gap-2 border-b border-border-soft px-2.5 py-1.5 text-left font-mono text-[10.5px]", i === at ? "bg-surface-hi" : "hover:bg-surface", i > s.beaten && "opacity-60")} key={x.n} onClick={() => setAt(i)} type="button">
            <span className={cn("w-4", i < s.beaten ? "text-success" : "text-primary")}>{i < s.beaten ? "✓" : i === s.beaten ? "❯" : ""}</span><span className="min-w-0 flex-1"><span className="text-foreground">{x.n}. {x.name}</span><span className="block truncate text-text-dim">{x.reward}</span></span><span className="text-text-muted">{short(x.hp)}</span>
          </button>))}</Panel>
        <div className="flex flex-col gap-3">
          {at === s.beaten ? (
            <><Panel className="flex flex-col gap-3"><Next big s={s} /><HpBar s={s} /><Numbers s={s} /></Panel>
              {JOBS.map(({ key, label }) => <Panel key={key}><div className="mb-2 flex items-center gap-3 font-mono"><Toggle label={label} on={switches[key]} onClick={() => onSwitch(key)} /><span className="flex-1 text-[12px] text-foreground">{s.jobs[key].now}</span><Btn blocked={s.jobs[key].blocked} label="only this, once" onClick={() => run(key)} /></div><div className={cn(DIM, "mb-2")}>{s.jobs[key].reason}</div>{key === "buy" ? <><Buys s={s} /><div className="mt-2"><After list={s.later} /></div></> : <HandGuide s={s} />}</Panel>)}
              <Panel><ToYou s={s} /></Panel></>
          ) : (
            <Panel><div className="font-mono text-[18px] text-foreground">{o.name}</div><div className={DIM}>{short(o.hp)} HP · {o.charges} Depth Charges · {o.reward}</div><div className={cn(DIM, "mt-2")}>{at < s.beaten ? "Beaten: its bonus is yours for good." : `It needs about ${(o.hp / s.strengthAfter).toFixed(1)} times today's Strength, and ${o.charges - s.charges} more Depth Charges lie in its way.`}</div></Panel>
          )}
          <Panel title="past Minehead Cycles"><Past /></Panel>
        </div>
      </div>
    </div>
  );
};

/** The dashboard's daily block; `shortage`: a second block with what the plans are short of. */
export const Dashboard = ({ s, shortage, go }: { s: Situation; shortage: boolean; go: () => void }) => (
  <>
    <PageHead path="dashboard" title="dashboard" />
    <div className="mb-2.5 grid grid-cols-4 gap-2"><Stat label="engine" value="idle" /><Stat label="queue" value="0" /><Stat label="session" value="2h 10m" /><Stat label="last-run" value="—" /></div>
    <Block tag="alerts" title="daily"><div className="grid grid-cols-3 gap-1.5">
      <QuickTile desc="10 gem-boss kills available today" label="boss-farmer" onClick={go} /><QuickTile desc="5 Jewel Cogs left today" label="construction" onClick={go} />
      {s.tries > 0 && <QuickTile desc={s.finish ? "an unfinished game stands" : `${s.tries} daily tries left, ${span(s.hoursToReset)} to the reset`} label="minehead" onClick={go} />}
    </div></Block>
    {shortage && !s.locked && s.wish && <Block tag="plans" title="waiting for"><div className="grid grid-cols-3 gap-1.5"><QuickTile desc={`${s.wish.name} ${s.wish.to}: ${short(s.wish.missing)} Mine Currency short, ${span(s.wish.missing / 3119)}`} label="minehead" onClick={go} /></div></Block>}
    <Block tag="scripts" title="quick-launch"><div className="grid grid-cols-3 gap-1.5"><QuickTile desc="merge sushi" label="sushi-station" onClick={go} /><QuickTile desc="beat the Opponents" label="minehead" onClick={go} /></div></Block>
  </>
);
