// Alchemy Auto on the page (#709): start and stop, what it does now or when it
// comes back and why, and what it did.
import type { ReactNode } from "react";
import { Alert } from "@/components/terminal/alert";
import { Block } from "@/components/terminal/block";
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import {
  type AlchemySession,
  CYCLES_SHOWN,
} from "@/shared/alchemy/cycle-summary";
import type { AlchemyJob } from "@/shared/alchemy/due";
import { whenText } from "../../world-7/research/auto-words";
import type { AutoView } from "./auto-view";
import { autoText, cycleWords, failureText, switchText } from "./auto-words";

export const AUTO_LABEL = "start Alchemy Auto";

export const AutoPanel = ({
  auto,
  button,
}: {
  auto: AutoView;
  button: ReactNode;
}) => {
  const failure = failureText(auto);
  return (
    <Block className="mb-0" tag="auto" title="alchemy auto">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {button}
        <span
          className="min-w-[260px] flex-1 font-mono text-[11px] leading-[1.5] text-text-dim"
          data-auto=""
        >
          {autoText(auto)}
        </span>
      </div>
      {failure !== null && (
        <Alert className="mt-2 mb-0" tone="warn">
          {failure}
        </Alert>
      )}
    </Block>
  );
};

/** The switch of a row; without a job the row is the player's for now. */
export const RowSwitch = ({
  job,
  auto: { switches, onSwitch },
}: {
  job: AlchemyJob | null;
  auto: AutoView;
}) =>
  job === null ? (
    <div className="px-3 pb-2 pl-[33px] text-[10.5px] text-text-dim">
      you do this
    </div>
  ) : (
    <TermCheckbox
      checked={switches[job]}
      className="px-3 pb-2 pl-[33px]"
      label={
        <span className="text-[10.5px] text-text-dim">
          {switchText(job, switches[job])}
        </span>
      }
      onChange={(on) => onSwitch(job, on)}
    />
  );

/** What Alchemy Auto did, closed until it is asked for. */
export const PastCycles = ({
  sessions,
}: {
  sessions: readonly AlchemySession[];
}) => (
  <Block className="mb-0" tag="auto" title="past Alchemy Cycles">
    <details className="font-mono text-[11px] text-text-dim">
      <summary className="cursor-pointer text-foreground">
        the last {CYCLES_SHOWN}, newest first
      </summary>
      {sessions.length === 0 && <p className="mt-2">none yet</p>}
      {sessions.map(({ sessionId, cycles }) => (
        <section className="mt-2" data-session={sessionId} key={sessionId}>
          <h3 className="text-text-muted">
            one start of Alchemy Auto, its last here{" "}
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
