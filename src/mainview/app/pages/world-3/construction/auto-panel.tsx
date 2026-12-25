// Construction Auto on the page (#522): start and stop, what it does now or
// when it comes back, what the player should know of it, and what it did.
import type { ReactNode } from "react";
import { Alert } from "@/components/terminal/alert";
import { Block } from "@/components/terminal/block";
import {
  type ConstructionSession,
  CYCLES_SHOWN,
} from "@/shared/construction/cycle-summary";
import { whenText } from "../../world-7/research/auto-words";
import type { AutoView } from "./auto-view";
import { autoNotes, autoText, cycleWords } from "./auto-words";

export const AUTO_LABEL = "start Construction Auto";

export const AutoPanel = ({
  auto,
  button,
}: {
  auto: AutoView;
  button: ReactNode;
}) => (
  <Block className="mb-0" tag="auto" title="construction auto">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {button}
      <span
        className="min-w-[260px] flex-1 font-mono text-[11px] leading-[1.5] text-text-dim"
        data-auto=""
      >
        {autoText(auto)}
      </span>
    </div>
    {autoNotes(auto).map(({ tone, text }) => (
      <Alert className="mt-2 mb-0" key={text} tone={tone}>
        {text}
      </Alert>
    ))}
  </Block>
);

/** What Construction Auto did, closed until it is asked for. */
export const PastCycles = ({
  sessions,
}: {
  sessions: readonly ConstructionSession[];
}) => (
  <Block className="mb-0" tag="auto" title="past Construction Cycles">
    <details className="font-mono text-[11px] text-text-dim">
      <summary className="cursor-pointer text-foreground">
        the last {CYCLES_SHOWN}, newest first
      </summary>
      {sessions.length === 0 && <p className="mt-2">none yet</p>}
      {sessions.map(({ sessionId, cycles }) => (
        <section className="mt-2" data-session={sessionId} key={sessionId}>
          <h3 className="text-text-muted">
            {cycles[0]!.hunt === undefined
              ? "one start of Construction Auto"
              : "one Cog hunt"}
            , its last here{" "}
            {whenText(cycles[0]!.start)}
          </h3>
          <ol className="mt-1 flex flex-col gap-2 leading-[1.5]">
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
        </section>
      ))}
    </details>
  </Block>
);
