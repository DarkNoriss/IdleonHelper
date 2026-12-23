// PROTOTYPE (#478), throwaway. A: the desk. The board is the page, as in the game; the jobs are a rail beside it.
import { useState } from "react";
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
  Toggle,
  type VariantProps,
  words,
} from "./prototype-parts";

export const VariantA = ({
  s,
  switches,
  onSwitch,
  goal,
  onGoal,
  run,
}: VariantProps) => {
  const [look, setLook] = useState<Look>("changes");
  return (
    <div className="flex flex-col gap-3">
      <RateTiles s={s} />
      <div className="grid items-start gap-3 lg:grid-cols-[1fr_300px]">
        <Panel
          right={<LookPick look={look} onLook={setLook} s={s} />}
          title="Cog board"
        >
          <Board big look={look} s={s} />
          <div className="mt-2">
            <BoardWhy s={s} />
          </div>
        </Panel>
        <div className="flex flex-col gap-3">
          <Panel title={s.headline}>
            <p className="mb-2 font-mono text-[11px] leading-[1.5] text-text-dim">
              {s.next}
            </p>
            <AutoBtn run={run} s={s} />
          </Panel>
          <Panel title="Jobs">
            <ul className="flex flex-col gap-3 font-mono">
              {s.jobs.map((j) => (
                <li
                  className={cn(
                    "flex items-start gap-2",
                    !j.due && "opacity-60"
                  )}
                  key={j.key}
                >
                  <Toggle
                    label={j.setting}
                    on={switches[j.key]}
                    onClick={() => onSwitch(j.key, !switches[j.key])}
                  />
                  <div
                    className="min-w-0 flex-1 text-[11px] text-foreground"
                    title={j.reason}
                  >
                    {words(j, switches[j.key])}
                    <div className="mt-1 flex items-center gap-2 text-[9.5px] text-text-muted">
                      <Btn
                        blocked={j.pending ? "planning" : j.blocked}
                        label="once"
                        onClick={() => run(j.key)}
                      />
                      {j.warn}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
          <GoalPick goal={goal} onGoal={onGoal} />
        </div>
      </div>
      <Notes s={s} />
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <Panel title="Buildings">
          <Buildings s={s} />
        </Panel>
        <div className="flex flex-col gap-3">
          <Panel title="Flags">
            <Flags s={s} />
          </Panel>
          <Panel title="New Cogs">
            <Makers s={s} />
          </Panel>
        </div>
      </div>
      <Kinds />
    </div>
  );
};
