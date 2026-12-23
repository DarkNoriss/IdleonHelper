import { useState } from "react";
import { Alert } from "@/components/terminal/alert";
import { Block } from "@/components/terminal/block";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { fmtAge } from "@/lib/format-age";
import type { GridShape } from "@/types/research";
import type { ResearchGlance } from "./glance";
import { type JobKey, Jobs } from "./jobs";
import type { LayoutView } from "./layout-switch";
import type { RateWatch } from "./measured-rate";
import { Notes } from "./notes";
import { type GlanceState, useGlance } from "./use-glance";
import { type LensPlanState, useLensPlan } from "./use-lens-plan";
import { hoursAndMinutes } from "./words";

const Rate = ({ rate: { measured, changedSince } }: { rate: RateWatch }) => {
  const age = useTickingAge(measured?.at ?? null);
  if (measured === null) {
    return "EXP per hour: not measured yet. It takes two Saves with the same layout, a few minutes apart";
  }
  return `EXP per hour: ${Math.round(measured.perHour).toLocaleString("en-US")}, from two Saves ${hoursAndMinutes(measured.seconds)} apart, the later written ${fmtAge(Math.max(0, age ?? 0))}${changedSince ? ". The Save has changed since, so it may be different now" : ""}`;
};

const Status = ({
  glance,
  newer,
  rate,
}: {
  glance: ResearchGlance;
  newer: boolean;
  rate: RateWatch;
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
      <div className="mt-1">
        <Rate rate={rate} />
      </div>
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

/** The Research page of a state; `opened` is the row open at first and
 *  `viewed` the layout its board shows once there is a plan. */
export const ResearchView = ({
  state,
  plan,
  opened = "lenses",
  viewed = "changes",
}: {
  state: GlanceState;
  plan: LensPlanState;
  opened?: JobKey;
  viewed?: LayoutView;
}) => {
  const [open, setOpen] = useState<JobKey | null>(opened);
  const [view, setView] = useState<LayoutView>(viewed);
  if (state.kind !== "ready") {
    return <Alert>{MESSAGES[state.kind]}</Alert>;
  }
  const { glance, newer, rate } = state;
  return (
    <div className="flex flex-col gap-3">
      <Status glance={glance} newer={newer} rate={rate} />
      <Notes glance={glance} />
      <Jobs
        glance={glance}
        onOpen={setOpen}
        open={open}
        planned={{ lenses: plan, view, onView: setView }}
      />
    </div>
  );
};

const NO_SHAPES: readonly GridShape[] = [];

/** The Research page of a Save's text; "" for no Save. */
export const ResearchPage = ({ rawJson }: { rawJson: string }) => {
  const state = useGlance(rawJson);
  const plan = useLensPlan(
    state.kind === "ready" ? (state.glance.saved?.account ?? null) : null,
    state.kind === "ready" ? (state.rate.measured?.multiplier ?? null) : null,
    state.kind === "ready" ? state.glance.shapePlaces : NO_SHAPES
  );
  return <ResearchView plan={plan} state={state} />;
};
