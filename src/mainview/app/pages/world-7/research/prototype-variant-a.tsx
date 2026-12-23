// PROTOTYPE (#373), throwaway. A: the Sushi Station Advisor's layout, numbered steps first.
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import { cn } from "@/lib/utils";
import { Panel } from "../sushi-station/panel";
import {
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

export const VariantA = ({ s, switches, onSwitch, run }: VariantProps) => (
  <div className="flex flex-col gap-3">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[5px] border border-border bg-panel px-3 py-2">
      <span className="font-mono text-[10.5px] text-text-muted">manual:</span>
      <div className="flex flex-wrap gap-1.5">
        <AutoBtn run={run} s={s} />
        {s.jobs.map((j) => (
          <Btn
            blocked={
              s.planning && j.key !== "observations" ? "planning" : j.blocked
            }
            key={j.key}
            label={j.key === "buy" ? `buy (${s.buys.length})` : j.key}
            onClick={() => run(j.key)}
          />
        ))}
      </div>
      <div className="ml-auto flex flex-wrap items-baseline gap-x-4 font-mono text-[10.5px] text-text-dim">
        <Rate s={s} />
        <span>
          level {s.level} ({(s.levelPct * 100).toFixed(0)}%)
        </span>
        <span>points {s.points}</span>
        <span>rolls {s.rolls}</span>
      </div>
    </div>
    <Panel
      aside={
        s.planning ? "planning…" : (s.nextLook ?? "as of the Save, 2m ago")
      }
      title="what Research Auto would do next"
    >
      <ol className="flex flex-col">
        {s.jobs.map((j, n) => (
          <li
            className={cn(
              "flex gap-3 border-b border-border-soft px-3 py-2 font-mono last:border-b-0",
              (!switches[j.key] || !j.due) && "opacity-50"
            )}
            key={j.key}
          >
            <span className="w-4 text-[12px] text-text-muted">{n + 1}</span>
            <div className="flex-1">
              <div className="flex text-[12px] text-foreground">
                {s.planning && j.key !== "observations"
                  ? `${j.title}: planning…`
                  : j.decision}
                {!switches[j.key] && (
                  <span className="ml-2 text-[9.5px] text-text-muted">
                    (off in settings: you do this)
                  </span>
                )}
                <span className="ml-auto text-text-dim">
                  {j.now && <>now {j.now}</>}
                  {j.later && <> · 30 days {j.later}</>}
                </span>
              </div>
              <div className="text-[10.5px] text-text-dim">
                because {j.reason}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <Panel title="settings that change the steps above">
        <div className="flex flex-col gap-2 px-3 py-2.5">
          {s.jobs.map((j) => (
            <TermCheckbox
              checked={switches[j.key]}
              key={j.key}
              label={j.setting}
              onChange={(v) => onSwitch(j.key, v)}
            />
          ))}
        </div>
      </Panel>
      <Panel title="good to know">
        <div className="flex flex-col gap-2 px-3 py-2.5">
          <Investing s={s} />
          <Notes notes={s.notes} />
        </div>
      </Panel>
    </div>
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <Panel title="observations">
        <div className="flex flex-col gap-2 px-3 py-2.5">
          <ObservationBoard look="both" s={s} />
          <LensLegend />
        </div>
      </Panel>
      <Panel title="grid">
        <div className="flex flex-col gap-2 px-3 py-2.5">
          <GridBoard look="both" s={s} />
          <GridLegend />
        </div>
      </Panel>
    </div>
  </div>
);
