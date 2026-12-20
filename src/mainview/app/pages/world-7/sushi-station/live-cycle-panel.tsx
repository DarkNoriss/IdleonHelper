import { cn } from "@/lib/utils";
import type { LiveCycle, LiveStepState } from "@/shared/sushi/live-cycle";
import { livePanel } from "./live-view";
import { Panel } from "./panel";

const STATE_CLASS: Record<LiveStepState, string> = {
  done: "text-success",
  now: "text-primary",
  next: "text-text-muted",
  skipped: "text-text-muted line-through",
};

const LiveChip = ({ text }: { text: string }) => (
  <span
    className="rounded-sm border border-primary px-1 text-[8.5px] tracking-[0.5px] whitespace-nowrap text-primary uppercase"
    title="Auto's own plan, from the Board it read on screen"
  >
    {text}
  </span>
);

/**
 * "What Auto would do next" while Auto's Queue item is in the Queue (#278):
 * the steps Auto planned from the screen, each marked, with its latest log
 * line and its counts; between Cycles, the steps the last Cycle ended with.
 */
export const LiveCyclePanel = ({
  live,
  now,
}: {
  live: LiveCycle;
  now: number;
}) => {
  const panel = livePanel(live, now);
  return (
    <Panel aside={<LiveChip text={panel.chip} />} title={panel.title}>
      <div data-live-phase={live.phase}>
        {panel.empty !== null && (
          <div className="px-3 py-2 font-mono text-[11px] text-text-dim">
            {panel.empty}
          </div>
        )}
        <ol className="flex flex-col">
          {panel.steps.map((step, i) => (
            <li
              className={cn(
                "flex gap-3 border-b border-border-soft px-3 py-2 font-mono",
                step.state === "now" && "bg-surface",
                step.youDoThis && "opacity-45"
              )}
              data-step-state={step.state ?? "planned"}
              key={step.kind}
            >
              <span className="w-4 text-[12px] text-text-muted">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2 text-[12px] text-foreground">
                  <span>
                    {step.decision}
                    {step.youDoThis && (
                      <span className="ml-2 text-[9.5px] text-text-muted">
                        (off in settings: you do this)
                      </span>
                    )}
                  </span>
                  {step.state !== null && (
                    <span
                      className={cn(
                        "ml-auto shrink-0 text-[9.5px] uppercase",
                        STATE_CLASS[step.state]
                      )}
                    >
                      {step.state}
                    </span>
                  )}
                </div>
                <div className="text-[10.5px] leading-[1.5] break-words text-text-dim">
                  because {step.reason}
                </div>
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-col gap-0.5 px-3 py-2 font-mono text-[10.5px]">
          {panel.ended !== null && (
            <span className="text-warn" data-live-ended>
              {panel.ended}
            </span>
          )}
          {panel.now !== null && (
            <span
              className={cn(
                "break-words",
                panel.now.warn ? "text-warn" : "text-foreground"
              )}
              data-live-now
            >
              now: {panel.now.text}
            </span>
          )}
          <span className="text-text-dim" data-live-counters>
            {panel.counters}
          </span>
        </div>
      </div>
    </Panel>
  );
};
