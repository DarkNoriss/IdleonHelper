import { useState } from "react";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { fmtAge } from "@/lib/format-age";
import type { ResearchGlance } from "./glance";
import { type JobKey, Jobs } from "./jobs";
import { Notes } from "./notes";
import { type GlanceState, useGlance } from "./use-glance";

const Status = ({
  glance,
  newer,
}: {
  glance: ResearchGlance;
  newer: boolean;
}) => {
  const age = useTickingAge(glance.savedAt);
  const { level, levelProgress } = glance;
  return (
    <div className="rounded-[5px] border border-border bg-panel p-3 font-mono text-[11px] text-text-dim">
      <div className="text-[14px] text-foreground">
        {level === null ? "Research level unknown" : `Research level ${level}`}
        {levelProgress !== null &&
          `, ${Math.floor(levelProgress * 100)}% to the next`}
      </div>
      <div className="mt-1">EXP per hour: not measured yet</div>
      <div className="mt-1">
        as of the Save, {age === null ? "age unknown" : fmtAge(age)}
        {newer && " · reading a newer one…"}
      </div>
    </div>
  );
};

const Message = ({ children }: { children: string }) => (
  <div className="rounded-[5px] border border-border bg-panel p-4 text-center font-mono text-[11px] text-text-dim">
    {children}
  </div>
);

const MESSAGES: Record<Exclude<GlanceState["kind"], "ready">, string> = {
  "no-save": "no Save yet: sign in to sync one",
  reading: "reading Research from the Save…",
  failed: "Research could not be read from this Save",
  "no-research": "this Save holds no Research",
};

/** The Research page of a state; `opened` is the row open at first. */
export const ResearchView = ({
  state,
  opened = "lenses",
}: {
  state: GlanceState;
  opened?: JobKey;
}) => {
  const [open, setOpen] = useState<JobKey | null>(opened);
  if (state.kind !== "ready") {
    return <Message>{MESSAGES[state.kind]}</Message>;
  }
  const { glance, newer } = state;
  return (
    <div className="flex flex-col gap-3">
      <Status glance={glance} newer={newer} />
      <Notes glance={glance} />
      <Jobs glance={glance} onOpen={setOpen} open={open} />
    </div>
  );
};

/** The Research page of a Save's text; "" for no Save. */
export const ResearchPage = ({ rawJson }: { rawJson: string }) => (
  <ResearchView state={useGlance(rawJson)} />
);
