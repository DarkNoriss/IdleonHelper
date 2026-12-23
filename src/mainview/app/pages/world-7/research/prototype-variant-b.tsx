// PROTOTYPE (#373), throwaway. B: the desk. The two boards are the page; the plan is drawn on them.
import { useState } from "react";
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import { cn } from "@/lib/utils";
import {
  GridBoard,
  GridLegend,
  LensLegend,
  type Look,
  ObservationBoard,
  SquareText,
} from "./prototype-boards";
import {
  AutoBtn,
  Btn,
  Investing,
  Notes,
  Rate,
  type VariantProps,
} from "./prototype-parts";
import { data, PLACES } from "./prototype-view";

type Picked = { kind: "o" | "i"; id: number } | null;
const LOOKS: { key: Look; label: string }[] = [
  { key: "now", label: "today" },
  { key: "both", label: "changes" },
  { key: "plan", label: "after" },
];

export const VariantB = ({ s, switches, onSwitch, run }: VariantProps) => {
  const [look, setLook] = useState<Look>("both");
  const [picked, setPicked] = useState<Picked>(null);
  const shown = s.planning ? "now" : look;
  const ob = picked?.kind === "o" ? data.observations[picked.id] : undefined;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <AutoBtn run={run} s={s} />
        <Rate s={s} />
        <span className="font-mono text-[11px] text-text-dim">
          level {s.level} · {s.points} points · {s.rolls} rolls
        </span>
        <div className="ml-auto flex overflow-hidden rounded-[3px] border border-border font-mono text-[11px]">
          {LOOKS.map((l) => (
            <button
              className={cn(
                "px-3 py-1",
                shown === l.key
                  ? "bg-primary text-primary-ink"
                  : "bg-surface text-text-dim"
              )}
              key={l.key}
              onClick={() => setLook(l.key)}
              type="button"
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
      <div className="font-mono text-[12px] text-foreground">
        {s.headline}
        {s.nextLook && (
          <span className="text-text-dim">. Next look {s.nextLook}</span>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_1.1fr]">
        <div className="flex flex-col gap-2 rounded-[5px] border border-border bg-panel p-2">
          <GridBoard
            look={shown}
            onPick={(id) => setPicked({ kind: "i", id })}
            picked={picked?.kind === "i" ? picked.id : null}
            s={s}
          />
          <GridLegend />
          <div className="flex flex-wrap gap-1.5">
            {s.jobs
              .filter((j) => j.key === "buy" || j.key === "shapes")
              .map((j) => (
                <Btn
                  blocked={s.planning ? "planning" : j.blocked}
                  key={j.key}
                  label={`${j.key}${j.now ? ` ${j.now}` : ""}`}
                  onClick={() => run(j.key)}
                />
              ))}
          </div>
        </div>
        <div className="flex flex-col gap-2 rounded-[5px] border border-border bg-panel p-2">
          <ObservationBoard
            look={shown}
            onPick={(id) => setPicked({ kind: "o", id })}
            picked={picked?.kind === "o" ? picked.id : null}
            s={s}
          />
          <LensLegend />
          <div className="flex flex-wrap gap-1.5">
            {s.jobs
              .filter((j) => j.key === "lenses" || j.key === "observations")
              .map((j) => (
                <Btn
                  blocked={
                    s.planning && j.key === "lenses" ? "planning" : j.blocked
                  }
                  key={j.key}
                  label={`${j.key}${j.now ? ` ${j.now}` : ""}`}
                  onClick={() => run(j.key)}
                />
              ))}
          </div>
        </div>
      </div>
      <div className="min-h-[52px] rounded-[5px] border border-border-soft bg-panel-2 px-3 py-2 font-mono text-[11px] leading-[1.5] text-text-dim">
        {ob ? (
          <span>
            <b className="text-foreground">{ob.name}</b>{" "}
            {ob.found
              ? `Insight ${s.snap.ins[ob.o]}, next level ${((s.snap.insPct[ob.o] ?? 0) * 100).toFixed(0)}% done`
              : `not found: ${PLACES[ob.o]}, needs a roll of ${ob.roll} or more`}
          </span>
        ) : picked?.kind === "i" ? (
          <SquareText i={picked.id} />
        ) : (
          "Click an Observation or a square for what it does and why the plan touches it"
        )}
      </div>
      <Investing s={s} />
      <Notes notes={s.notes} />
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {s.jobs.map((j) => (
          <TermCheckbox
            checked={switches[j.key]}
            key={j.key}
            label={j.setting}
            onChange={(v) => onSwitch(j.key, v)}
          />
        ))}
      </div>
    </div>
  );
};
