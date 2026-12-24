// What is due by the rule Minehead Auto will go by (#571), for the Save and the
// plan on the page. The rule plans nothing, so the render may ask it (ADR 0014).
import { useTickingAge } from "@/hooks/use-ticking-age";
import {
  type DueInput,
  decideDue,
  type MineheadJob,
  type Verdicts,
} from "@/shared/minehead/due";
import { dueLine, dueWords } from "@/shared/minehead/due-words";
import { DueText } from "../research/due-line";

export type DueNow = Omit<DueInput, "now">;

/** Asked again as time passes, for the daily reset. */
const useVerdicts = (input: DueNow): Verdicts =>
  decideDue({ ...input, now: useTickingAge(0)! });

export const DueSummary = ({ input }: { input: DueNow }) => (
  <div className="font-mono text-[12px] text-foreground" data-due-now>
    {dueLine(useVerdicts(input))}
  </div>
);

export const DueReason = ({
  input,
  job,
}: {
  input: DueNow;
  job: MineheadJob;
}) => <DueText {...dueWords(useVerdicts(input)[job])} />;
