import { useState } from "react";
import { Alert } from "@/components/terminal/alert";
import { Block } from "@/components/terminal/block";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { fmtAge } from "@/lib/format-age";
import type { ResearchGlance } from "./glance";
import { type JobKey, Jobs, type TripProps } from "./jobs";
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
    <Block
      className="mb-0 font-mono text-[11px] text-text-dim"
      tag="save"
      title="research"
    >
      <div className="text-[14px] text-foreground">
        {level === null ? "Research level unknown" : `Research level ${level}`}
        {levelProgress !== null &&
          `, ${Math.floor(levelProgress * 100)}% to the next`}
      </div>
      <div className="mt-1">EXP per hour: not measured yet</div>
      <div className="mt-1">
        {age === null
          ? "as of the Save, age unknown"
          : `as of the Save, written ${fmtAge(Math.max(0, age))} by the game's clock`}
        {newer && " · reading a newer one…"}
      </div>
    </Block>
  );
};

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
  ...trip
}: {
  state: GlanceState;
  opened?: JobKey;
} & TripProps) => {
  const [open, setOpen] = useState<JobKey | null>(opened);
  if (state.kind !== "ready") {
    return <Alert>{MESSAGES[state.kind]}</Alert>;
  }
  const { glance, newer } = state;
  return (
    <div className="flex flex-col gap-3">
      <Status glance={glance} newer={newer} />
      <Notes glance={glance} />
      <Jobs glance={glance} onOpen={setOpen} open={open} {...trip} />
    </div>
  );
};

/** The Research page of a Save's text; "" for no Save. */
export const ResearchPage = ({
  rawJson,
  ...trip
}: { rawJson: string } & TripProps) => (
  <ResearchView state={useGlance(rawJson)} {...trip} />
);
