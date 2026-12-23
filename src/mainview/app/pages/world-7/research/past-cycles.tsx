import type { ResearchCycleLine } from "@/shared/research/cycle-summary";
import { cycleWords } from "./auto-words";

/** What Research Auto did, closed until it is asked for. */
export const PastCycles = ({
  cycles,
}: {
  cycles: readonly ResearchCycleLine[];
}) => (
  <details className="rounded-[5px] border border-border bg-panel px-3 py-2.5 font-mono text-[11px] text-text-dim">
    <summary className="cursor-pointer text-[12px] text-foreground">
      past Research Cycles
    </summary>
    {cycles.length === 0 ? (
      <p className="mt-2">none yet</p>
    ) : (
      <ol className="mt-2 flex flex-col gap-2 leading-[1.5]">
        {cycles.map((cycle) => {
          const [head, ...lines] = cycleWords(cycle);
          return (
            <li data-cycle={cycle.ended} key={cycle.start}>
              <span className="block text-foreground">{head}</span>
              {lines.map((line) => (
                <span className="block" key={line}>
                  {line}
                </span>
              ))}
            </li>
          );
        })}
      </ol>
    )}
  </details>
);
