import { Block } from "@/components/terminal/block";
import {
  CYCLES_SHOWN,
  type ResearchCycleLine,
} from "@/shared/research/cycle-summary";
import { cycleWords } from "./auto-words";

/** What Research Auto did, closed until it is asked for. */
export const PastCycles = ({
  cycles,
}: {
  cycles: readonly ResearchCycleLine[];
}) => (
  <Block className="mb-0" tag="auto" title="past Research Cycles">
    <details className="font-mono text-[11px] text-text-dim">
      <summary className="cursor-pointer text-foreground">
        the last {CYCLES_SHOWN}, newest first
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
  </Block>
);
