// PROTOTYPE (#478), throwaway. B: one row per job, as on the Research page. Switch, reason, gain and one-use button stand together; a row opens.
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/utils";
import {
  AutoBtn,
  Board,
  BoardWhy,
  Btn,
  Buildings,
  Flags,
  GoalPick,
  Kinds,
  type Look,
  LookPick,
  Makers,
  Notes,
  RateTiles,
  Surplus,
  Toggle,
  type VariantProps,
  words,
} from "./prototype-parts";
import type { JobKey } from "./prototype-view";

export const VariantB = ({
  s,
  switches,
  onSwitch,
  goal,
  onGoal,
  run,
}: VariantProps) => {
  const [open, setOpen] = useState<JobKey | null>("board"),
    [look, setLook] = useState<Look>("changes");
  const inside: Record<JobKey, ReactNode> = {
    buildings: <Buildings s={s} />,
    flags: <Flags s={s} />,
    trash: <Surplus s={s} />,
    collect: <Makers s={s} />,
    board: (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <LookPick look={look} onLook={setLook} s={s} />
          <GoalPick goal={goal} onGoal={onGoal} />
        </div>
        <Board look={look} s={s} />
        <BoardWhy s={s} />
      </>
    ),
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-[5px] border border-border bg-panel p-3">
        <div className="flex flex-wrap items-start justify-between gap-3 font-mono">
          <div>
            <div className="text-[14px] text-foreground">{s.headline}</div>
            <div className="text-[11px] text-text-dim">{s.next}</div>
          </div>
          <AutoBtn run={run} s={s} />
        </div>
        <RateTiles s={s} />
      </div>
      <Notes s={s} />
      <div className="overflow-hidden rounded-[5px] border border-border bg-panel">
        {s.jobs.map((j) => {
          const on = switches[j.key];
          return (
            <section
              className="border-b border-border-soft last:border-b-0"
              key={j.key}
            >
              <div className="flex items-start gap-3 px-3 py-2.5 font-mono">
                <Toggle
                  label={j.setting}
                  on={on}
                  onClick={() => onSwitch(j.key, !on)}
                />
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
                    {words(j, on)}
                  </div>
                  {!j.pending && (
                    <div className="pl-4 text-[10.5px] leading-[1.5] text-text-dim">
                      {j.reason}
                    </div>
                  )}
                </button>
                <div className="w-[110px] shrink-0 text-right text-[10.5px] text-text-dim">
                  {!j.pending && j.gain && (
                    <>
                      <b className="text-success">{j.gain}</b>
                      <div>{j.gainNote}</div>
                    </>
                  )}
                </div>
                <div className="flex w-[130px] shrink-0 flex-col items-end gap-1 text-right text-[9.5px] leading-[1.4] text-text-muted">
                  <Btn
                    blocked={j.pending ? "planning" : j.blocked}
                    label="only this, once"
                    onClick={() => run(j.key)}
                  />
                  {j.pending ? "" : (j.blocked ?? j.warn)}
                </div>
              </div>
              {open === j.key && (
                <div className="flex flex-col gap-3 border-t border-border-soft bg-panel-2/40 px-4 py-3">
                  {inside[j.key]}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <Kinds />
    </div>
  );
};
