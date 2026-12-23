// The open Lenses row: the board with the today / changes / after switch, and
// why the plan moves what it moves.
import type { PlacedLens } from "@/shared/research/rules";
import type { ResearchGlance } from "./glance";
import { LayoutSwitch, type LayoutView } from "./layout-switch";
import { lensMarks } from "./lens-changes";
import { onceText, whyText } from "./lens-words";
import { ObservationBoard } from "./observation-board";
import type { LensAnswer } from "./plan-job";
import type { LensPlanState } from "./use-lens-plan";
import { bonusName, count } from "./words";

const PlanWords = ({
  answer,
  before,
}: {
  answer: LensAnswer;
  before: readonly PlacedLens[];
}) => {
  const { invest, once, in30Days, additiveMeasured } = answer;
  const missing =
    in30Days.missing.length > 0
      ? `${count(in30Days.missing.length, "bonus counts", "bonuses count")} as 0: ${in30Days.missing.map(bonusName).join(", ")}`
      : "";
  const unsure = [
    additiveMeasured
      ? ""
      : "the Additive part of the Research multiplier is not measured yet",
    missing,
  ].filter((reason) => reason !== "");
  return (
    <div className="flex flex-col gap-1 font-mono text-[11px] leading-[1.5] text-text-dim">
      {invest.moves > 0 && (
        <p className="text-foreground">{whyText(before, invest)}.</p>
      )}
      {invest.moves > 0 && (
        <p>
          The plan counts the next 30 days, with the Lenses planned again every
          day.
        </p>
      )}
      <p>{onceText(answer)}.</p>
      {!(invest.proven && once.proven) && (
        <p className="text-warn">
          Not proven best: the search stopped at its limit, and this is the best
          layout it found.
        </p>
      )}
      {invest.moves + once.moves > 0 && unsure.length > 0 && (
        <p>Over 30 days it is an estimate: {unsure.join(", and ")}.</p>
      )}
    </div>
  );
};

const PENDING: Record<Exclude<LensPlanState["kind"], "ready">, string> = {
  none: "no plan: the Research level is not known",
  planning: "planning…",
  failed: "the Lenses could not be planned",
};

export const LensBoard = ({
  glance,
  plan,
  view,
  onView,
}: {
  glance: ResearchGlance;
  plan: LensPlanState;
  view: LayoutView;
  onView: (view: LayoutView) => void;
}) => {
  const { observations, missing } = glance;
  if (observations.length === 0) {
    return (
      <span className="font-mono text-[11px] text-text-dim">
        no Observation to show
      </span>
    );
  }
  const answer = plan.kind === "ready" ? plan.answer : null;
  const before = observations.flatMap(({ observation, lenses }) =>
    lenses.map((kind) => ({ kind, observation }))
  );
  const after = answer?.invest.lenses ?? before;
  const shown = answer === null ? "today" : view;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <LayoutSwitch onView={onView} planned={answer !== null} view={view} />
        {plan.kind !== "ready" && (
          <span className="font-mono text-[11px] text-text-dim">
            {PENDING[plan.kind]}
          </span>
        )}
      </div>
      <ObservationBoard
        marks={
          new Map(
            observations.map(({ observation }) => [
              observation,
              lensMarks(before, after, observation, shown),
            ])
          )
        }
        observations={observations}
        rolls={
          new Map(missing.map(({ observation, roll }) => [observation, roll]))
        }
        withChanges={shown === "changes"}
      />
      {answer !== null && glance.lenses.size > 0 && (
        <PlanWords answer={answer} before={before} />
      )}
    </div>
  );
};
