import { useState } from "react";
import { Alert } from "@/components/terminal/alert";
import { Block } from "@/components/terminal/block";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { fmtAge } from "@/lib/format-age";
import { hoursAndMinutes } from "@/lib/hours-and-minutes";
import { leftToPlayer } from "@/shared/research/due-now";
import type { GridShape } from "@/types/research";
import type { ResearchAdditive, ResearchRate } from "@/types/scripts";
import { AutoPanel } from "./auto-panel";
import { NO_AUTO } from "./auto-view";
import { ForecastPanel } from "./forecast-panel";
import type { ResearchGlance } from "./glance";
import { type JobKey, Jobs, type MainProps } from "./jobs";
import type { LayoutView } from "./layout-switch";
import type { RateWatch } from "./measured-rate";
import { Notes } from "./notes";
import { PastCycles } from "./past-cycles";
import { type ScreenRate, screenRate } from "./screen-rate";
import { type ForecastState, useForecast } from "./use-forecast";
import { type GlanceState, useGlance } from "./use-glance";
import { type LensPlanState, useLensPlan } from "./use-lens-plan";

const perHourText = (value: number): string =>
  Math.round(value).toLocaleString("en-US");

const Rate = ({
  rate: { measured, changedSince },
  screen,
}: {
  rate: RateWatch;
  screen: ScreenRate | null;
}) => {
  const age = useTickingAge((screen ?? measured)?.at ?? null);
  if (screen !== null) {
    return `EXP per hour: ${perHourText(screen.perHour)}, read on the Research screen ${fmtAge(Math.max(0, age ?? 0))}${screen.now === null ? "" : `. The Save has changed since: about ${perHourText(screen.now)} now`}`;
  }
  if (measured === null) {
    return "EXP per hour: not measured yet. It takes two Saves with the same layout, a few minutes apart";
  }
  return `EXP per hour: ${perHourText(measured.perHour)}, from two Saves ${hoursAndMinutes(measured.seconds)} apart, the later written ${fmtAge(Math.max(0, age ?? 0))}${changedSince ? ". The Save has changed since, so it may be different now" : ""}`;
};

const Status = ({
  glance,
  newer,
  rate,
  screen,
}: {
  glance: ResearchGlance;
  newer: boolean;
  rate: RateWatch;
  screen: ScreenRate | null;
}) => {
  const age = useTickingAge(glance.savedAt);
  const { level, levelProgress } = glance;
  return (
    <Block
      className="mb-0 self-start font-mono text-[11px] text-text-dim"
      tag="save"
      title="research"
    >
      <div className="text-[14px] text-foreground">
        {level === null ? "Research level unknown" : `Research level ${level}`}
        {levelProgress !== null &&
          `, ${Math.floor(levelProgress * 100)}% to the next`}
      </div>
      <div className="mt-1">
        <Rate rate={rate} screen={screen} />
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

const WORKING: ForecastState = { kind: "working" };

/** The Research page of a state; `opened` is the row open at first and
 *  `viewed` the layout its board shows once there is a plan. */
export const ResearchView = ({
  state,
  plan,
  forecast = WORKING,
  opened = "lenses",
  viewed = "changes",
  screen = null,
  auto = NO_AUTO,
  autoButton,
  ...main
}: {
  state: GlanceState;
  plan: LensPlanState;
  forecast?: ForecastState;
  opened?: JobKey;
  viewed?: LayoutView;
  screen?: ScreenRate | null;
} & MainProps) => {
  const [open, setOpen] = useState<JobKey | null>(opened);
  const [view, setView] = useState<LayoutView>(viewed);
  if (state.kind !== "ready") {
    return <Alert>{MESSAGES[state.kind]}</Alert>;
  }
  const { glance, newer, rate } = state;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid items-start gap-3 lg:grid-cols-[1fr_400px]">
        <Status glance={glance} newer={newer} rate={rate} screen={screen} />
        <ForecastPanel state={forecast} />
      </div>
      <AutoPanel auto={auto} button={autoButton} />
      <Notes glance={glance} />
      <Jobs
        auto={auto}
        glance={glance}
        onOpen={setOpen}
        open={open}
        planned={{ lenses: plan, view, onView: setView }}
        {...main}
      />
      <PastCycles cycles={auto.cycles} />
    </div>
  );
};

const NO_SHAPES: readonly GridShape[] = [];

/** The Research page of a Save's text; "" for no Save. */
export const ResearchPage = ({
  rawJson,
  read = null,
  additive = null,
  auto = NO_AUTO,
  ...main
}: {
  rawJson: string;
  /** The rate a Run read last; null until one has. */
  read?: ResearchRate | null;
  /** The multiplier outside a plan, as a Run measured it. */
  additive?: ResearchAdditive | null;
} & MainProps) => {
  const state = useGlance(rawJson);
  const glance = state.kind === "ready" ? state.glance : null;
  const screen = screenRate(read, glance?.saved ?? null);
  const measured =
    screen?.multiplier ??
    (state.kind === "ready" ? (state.rate.measured?.multiplier ?? null) : null);
  const known =
    additive !== null && additive.character === glance?.saved?.character
      ? additive
      : null;
  const { lenses: lensesStay, shapes: shapesStay } = leftToPlayer(auto);
  const plan = useLensPlan(
    glance?.saved?.account ?? null,
    measured,
    known,
    glance?.shapePlaces ?? NO_SHAPES,
    {
      lensesStay,
      shapesStay,
      hiddenPoints:
        auto.hidden?.character === glance?.saved?.character
          ? (auto.hidden?.points ?? null)
          : null,
    }
  );
  const forecast = useForecast(glance, measured, known, plan, lensesStay);
  return (
    <ResearchView
      auto={auto}
      forecast={forecast}
      plan={plan}
      screen={screen}
      state={state}
      {...main}
    />
  );
};
