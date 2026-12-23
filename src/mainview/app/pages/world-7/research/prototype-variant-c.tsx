// PROTOTYPE (#373), throwaway. C: one row per job. The switch, the reason, the gain and the one-use
// button of a job stand together; a row opens to its board. No settings panel and no button bar.
import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  Curve,
  GridBoard,
  GridLegend,
  LensLegend,
  ObservationBoard,
} from "./prototype-boards";
import {
  AutoBtn,
  Btn,
  Investing,
  Notes,
  Rate,
  type VariantProps,
} from "./prototype-parts";
import {
  at,
  data,
  type JobKey,
  PLACES,
  type Situation,
  square,
} from "./prototype-view";

const Trip = () => (
  <table className="w-full font-mono text-[11px] text-text-dim">
    <tbody>
      {data.observations
        .slice(0, data.open)
        .filter((o) => !o.found)
        .map((o) => (
          <tr className="border-b border-border-soft last:border-b-0" key={o.o}>
            <td className="py-1 text-foreground">{o.name}</td>
            <td>{PLACES[o.o]}</td>
            <td>roll {o.roll} or more</td>
          </tr>
        ))}
    </tbody>
  </table>
);

const Buys = ({ s }: { s: Situation }) => (
  <div className="grid gap-3 md:grid-cols-[1fr_1.2fr]">
    <ol className="font-mono text-[11px] leading-[1.7] text-text-dim">
      {s.buys.map((b, n) => (
        <li key={`${b.i}-${b.to}`}>
          <span className="inline-block w-6 text-amber">{n + 1}</span>
          <span className="text-foreground">
            {at(b.i)} {square(b.i).name}
          </span>{" "}
          to {b.to} · {b.stage}
        </li>
      ))}
      {s.buys.length === 0 && <li>nothing to buy</li>}
    </ol>
    <GridBoard look="both" s={s} />
  </div>
);

export const VariantC = ({ s, switches, onSwitch, run }: VariantProps) => {
  const [open, setOpen] = useState<JobKey | null>("lenses");
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-4 rounded-[5px] border border-border bg-panel p-3 md:grid-cols-[1fr_300px]">
        <div className="flex flex-col items-start gap-2">
          <div className="font-mono text-[14px] text-foreground">
            {s.headline}
          </div>
          {s.nextLook && (
            <div className="font-mono text-[11px] text-text-dim">
              next look {s.nextLook}
            </div>
          )}
          <Rate s={s} />
          <div className="font-mono text-[11px] text-text-dim">
            level {s.level}, {(s.levelPct * 100).toFixed(0)}% to the next
          </div>
          <Investing s={s} />
          <AutoBtn run={run} s={s} />
        </div>
        {s.planning ? (
          <div className="self-center font-mono text-[11px] text-text-dim">
            working out the next 30 days…
          </div>
        ) : (
          <Curve day={s.investing?.day ?? null} />
        )}
      </div>
      <Notes notes={s.notes} />
      <div className="overflow-hidden rounded-[5px] border border-border bg-panel">
        {s.jobs.map((j) => {
          const on = switches[j.key];
          const pending = s.planning && j.key !== "observations";
          return (
            <section
              className="border-b border-border-soft last:border-b-0"
              key={j.key}
            >
              <div className="flex items-start gap-3 px-3 py-2.5 font-mono">
                <button
                  aria-label={j.setting}
                  aria-pressed={on}
                  className={cn(
                    "mt-0.5 h-[16px] w-[28px] shrink-0 rounded-full border p-px",
                    on
                      ? "border-primary bg-primary"
                      : "border-border bg-surface"
                  )}
                  onClick={() => onSwitch(j.key, !on)}
                  title={`${j.setting}: ${on ? "on" : "off"}`}
                  type="button"
                >
                  <span
                    className={cn(
                      "block h-[12px] w-[12px] rounded-full",
                      on ? "ml-auto bg-primary-ink" : "bg-text-muted"
                    )}
                  />
                </button>
                <button
                  className={cn(
                    "min-w-0 flex-1 text-left",
                    (!j.due || !on) && "opacity-60"
                  )}
                  onClick={() => setOpen(open === j.key ? null : j.key)}
                  type="button"
                >
                  <div className="text-[12px] text-foreground">
                    <span className="mr-1 inline-block w-3 text-text-muted">
                      {open === j.key ? "▾" : "▸"}
                    </span>
                    {pending ? `${j.title}: planning…` : j.decision}
                    {!on && (
                      <span className="text-text-muted"> (you do this)</span>
                    )}
                  </div>
                  {!pending && (
                    <div className="pl-4 text-[10.5px] leading-[1.5] text-text-dim">
                      {j.reason}
                    </div>
                  )}
                </button>
                <div className="w-[150px] shrink-0 text-right text-[10.5px] text-text-dim">
                  {!pending && j.now && (
                    <div>
                      <b
                        className={
                          j.now.startsWith("−") ? "text-warn" : "text-success"
                        }
                      >
                        {j.now}
                      </b>{" "}
                      {j.key === "observations" || j.key === "buy"
                        ? ""
                        : "at once"}
                    </div>
                  )}
                  {!pending && j.later && (
                    <div>
                      <b className="text-success">{j.later}</b> in 30 days
                    </div>
                  )}
                </div>
                <div className="flex w-[150px] shrink-0 flex-col items-end gap-1 text-right text-[9.5px] leading-[1.4] text-text-muted">
                  <Btn
                    blocked={pending ? "planning" : j.blocked}
                    label="only this, once"
                    onClick={() => run(j.key)}
                  />
                  {j.blocked ?? j.warn}
                </div>
              </div>
              {open === j.key && (
                <div className="flex flex-col gap-2 border-t border-border-soft bg-panel-2/40 px-4 py-3">
                  {j.key === "observations" ? (
                    <Trip />
                  ) : j.key === "buy" ? (
                    <Buys s={s} />
                  ) : j.key === "lenses" ? (
                    <>
                      <ObservationBoard
                        look={s.planning ? "now" : "both"}
                        s={s}
                      />
                      <LensLegend />
                    </>
                  ) : (
                    <>
                      <div className="mx-auto w-full max-w-[520px]">
                        <GridBoard
                          look={s.planning ? "now" : "both"}
                          s={{ ...s, buys: [] }}
                        />
                      </div>
                      <GridLegend />
                    </>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
