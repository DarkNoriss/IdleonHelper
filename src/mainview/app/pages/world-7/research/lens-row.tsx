// The open Lenses row: the board with the today / changes / after switch, and
// why the plan moves what it moves.
import type { LayoutAnswer } from "@/shared/research/plan";
import type { PlacedLens } from "@/shared/research/rules";
import type { ResearchGlance } from "./glance";
import { LayoutSwitch, type LayoutView } from "./layout-switch";
import { lensMarks } from "./lens-changes";
import { whyText } from "./lens-words";
import { ObservationBoard } from "./observation-board";
import type { LensPlanState } from "./use-lens-plan";
import { unsureText } from "./words";

const PlanWords = ({
  answer,
  before,
}: {
  answer: LayoutAnswer;
  before: readonly PlacedLens[];
}) => {
  const { lenses, additiveMeasured } = answer;
  const unsure = unsureText(additiveMeasured, lenses.missing);
  return (
    <div className="flex flex-col gap-1 font-mono text-[11px] leading-[1.5] text-text-dim">
      {lenses.moves > 0 && (
        <p className="text-foreground">{whyText(before, lenses)}.</p>
      )}
      <p>
        Today's EXP per hour never drops by this plan, and only the Optical
        Monocles are placed for later.
      </p>
      {!lenses.proven && (
        <p className="text-warn">
          Not proven best: the search stopped at its limit, and this is the best
          layout it found.
        </p>
      )}
      {lenses.moves > 0 && unsure !== "" && (
        <p>Over 30 days it is an estimate: {unsure}.</p>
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
  const after = answer?.lenses.lenses ?? before;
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
