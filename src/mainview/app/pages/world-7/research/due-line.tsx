import { cn } from "@/lib/utils";
import type { Verdict } from "@/shared/research/due";
import { dueWords } from "@/shared/research/due-words";

/** Whether a row's job is due now, and why or why not. */
export const DueLine = ({ verdict }: { verdict: Verdict }) => {
  const { state, why } = dueWords(verdict);
  return (
    <span
      className="block text-[10.5px] leading-[1.5] text-text-dim"
      data-due={state}
    >
      <span className={cn(state === "due" && "text-primary")}>{state}</span>:{" "}
      {why}
    </span>
  );
};
