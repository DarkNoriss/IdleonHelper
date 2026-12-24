import { cn } from "@/lib/utils";
import type { Verdict } from "@/shared/research/due";
import { type DueWords, dueWords } from "@/shared/research/due-words";

/** Whether a job is due now, and why or why not, for any page's rows. */
export const DueText = ({ state, why }: DueWords) => (
  <span
    className="block text-[10.5px] leading-[1.5] text-text-dim"
    data-due={state}
  >
    <span className={cn(state === "due" && "text-primary")}>{state}</span>:{" "}
    {why}
  </span>
);

export const DueLine = ({ verdict }: { verdict: Verdict }) => (
  <DueText {...dueWords(verdict)} />
);
