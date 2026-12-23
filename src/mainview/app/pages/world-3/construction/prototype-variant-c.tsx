// PROTOTYPE (#478), throwaway. C: the run sheet. Time runs down the left: what Construction Auto did, does next and waits for; the right shows the step picked.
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
  Panel,
  RateTiles,
  Surplus,
  Toggle,
  type VariantProps,
  words,
} from "./prototype-parts";
import type { JobKey } from "./prototype-view";

const PAST = [
  ["today 08:02", "3 levels, 5 Jewels, 41 Ultis, build rate x1.04"],
  ["today 04:01", "1 level, 44 Ultis, 38 trashed"],
  ["yesterday 23:58", "2 levels, board: 12 drags, Flaggy rate x1.21"],
];
const Head = ({ children }: { children: ReactNode }) => (
  <li className="mt-2 mb-1 text-[10px] text-text-muted first:mt-0">
    {children}
  </li>
);

export const VariantC = ({
  s,
  switches,
  onSwitch,
  goal,
  onGoal,
  run,
}: VariantProps) => {
  const [step, setStep] = useState<JobKey>("board"),
    [look, setLook] = useState<Look>("changes");
  const j = s.jobs.find((x) => x.key === step)!;
  const inside: Record<JobKey, ReactNode> = {
    buildings: <Buildings s={s} />,
    flags: <Flags s={s} />,
    trash: <Surplus s={s} />,
    collect: <Makers s={s} />,
    board: (
      <>
        <Board look={look} s={s} />
        <BoardWhy s={s} />
      </>
    ),
  };
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[330px_1fr]">
      <div className="flex flex-col gap-3">
        <div className="rounded-[5px] border border-border bg-panel p-3 font-mono">
          <div className="text-[14px] text-foreground">{s.headline}</div>
          <p className="mt-1 mb-2 text-[11px] leading-[1.5] text-text-dim">
            {s.next}
          </p>
          <AutoBtn run={run} s={s} />
        </div>
        <ul className="rounded-[5px] border border-border bg-panel p-3 font-mono text-[11px] text-text-dim">
          <Head>done (made up)</Head>
          {PAST.map(([t, w]) => (
            <li className="border-l-2 border-border py-1 pl-3" key={t}>
              <span className="text-text-muted">{t}</span> {w}
            </li>
          ))}
          <Head>this Construction Cycle, in this order</Head>
          {s.jobs.map((x, n) => (
            <li
              className={cn(
                "flex items-start gap-2 border-l-2 py-1.5 pl-3",
                x.due ? "border-primary" : "border-border",
                step === x.key && "bg-surface"
              )}
              key={x.key}
            >
              <button
                className={cn(
                  "min-w-0 flex-1 text-left",
                  x.due ? "text-foreground" : "opacity-60"
                )}
                onClick={() => setStep(x.key)}
                type="button"
              >
                <span className="text-amber">{n + 1}</span>{" "}
                {words(x, switches[x.key])}
                {x.gain && !x.pending && (
                  <b className="text-success"> {x.gain}</b>
                )}
              </button>
              <Toggle
                label={x.setting}
                on={switches[x.key]}
                onClick={() => onSwitch(x.key, !switches[x.key])}
              />
            </li>
          ))}
          <Head>later</Head>
          {s.later.map((l) => (
            <li
              className="border-l-2 border-dashed border-border py-1 pl-3"
              key={l.what}
            >
              <span className="text-amber">{l.when}</span> {l.what}
            </li>
          ))}
        </ul>
        <Notes s={s} />
      </div>
      <div className="flex flex-col gap-3">
        <RateTiles s={s} />
        <Panel
          right={
            <Btn
              blocked={j.pending ? "planning" : j.blocked}
              label={`only this, once${j.warn ? ` (${j.warn})` : ""}`}
              onClick={() => run(j.key)}
            />
          }
          title={j.title}
        >
          <div className="flex flex-col gap-3">
            <p className="font-mono text-[11px] text-text-dim">
              {j.pending ? "planning…" : j.reason}
              {j.blocked && !j.pending ? `. Cannot run now: ${j.blocked}` : ""}
            </p>
            {step === "board" && (
              <div className="flex flex-wrap justify-between gap-2">
                <LookPick look={look} onLook={setLook} s={s} />
                <GoalPick goal={goal} onGoal={onGoal} />
              </div>
            )}
            {inside[step]}
          </div>
        </Panel>
        <Kinds />
      </div>
    </div>
  );
};
