// What the Cog board row opens to: the board today, with the plan's changes or
// after them, and the Cog board goal.
import { cn } from "@/lib/utils";
import type { CogBoardGoal } from "@/shared/construction/goal";
import type { BoardLaying } from "@/types/scripts";
import {
  LayoutSwitch,
  type LayoutView,
} from "../../world-7/research/layout-switch";
import { CogBoard } from "./cog-board";
import type { ConstructionGlance } from "./glance";
import {
  autoWeightsText,
  GOALS,
  movesText,
  newBoard,
  NO_PLAN,
  stayingText,
  withPlannedHours,
} from "./plan-words";
import type { BoardPlanState } from "./use-board-plan";

/** What the rows know beside the Save. */
export type Planned = {
  plan: BoardPlanState;
  goal: CogBoardGoal;
  onGoal: (goal: CogBoardGoal) => void;
  /** The Flags are the player's, so the plan leaves them. */
  flagsStay: boolean;
  view: LayoutView;
  onView: (view: LayoutView) => void;
  /** How the Script's last laying ended; null when there was none. */
  laying: BoardLaying | null;
};

const GoalSwitch = ({
  goal,
  onGoal,
  weightsWords,
}: Pick<Planned, "goal" | "onGoal"> & { weightsWords: string }) => (
  <div className="flex flex-col gap-1 font-mono text-[11px] text-text-dim">
    <fieldset
      aria-label="Cog board goal"
      className="flex flex-wrap items-center gap-1"
    >
      <span className="pr-1">Cog board goal</span>
      {GOALS.map((one) => (
        <button
          aria-pressed={goal === one.goal}
          className={cn(
            "rounded-[3px] border border-border-soft px-2 py-0.5",
            goal === one.goal
              ? "border-primary-dim text-primary"
              : "hover:text-foreground"
          )}
          data-goal={one.goal}
          key={one.goal}
          onClick={() => onGoal(one.goal)}
          type="button"
        >
          {one.name}
        </button>
      ))}
    </fieldset>
    <p>{GOALS.find((one) => one.goal === goal)?.words}.</p>
    {weightsWords !== "" && <p data-weights="">{weightsWords}.</p>}
  </div>
);

export const BoardDetail = ({
  glance,
  planned: { plan, goal, onGoal, view, onView },
  pointed,
}: {
  glance: ConstructionGlance;
  planned: Planned;
  pointed: number | null;
}) => {
  const next = newBoard(plan);
  const shown = next === null ? "today" : view;
  const staying = plan.kind === "ready" ? stayingText(glance, plan.plan) : "";
  return (
    <div className="flex flex-col gap-3">
      <GoalSwitch
        goal={goal}
        onGoal={onGoal}
        weightsWords={autoWeightsText(goal, plan)}
      />
      <div className="flex items-center gap-3 font-mono text-[11px] text-text-dim">
        <LayoutSwitch onView={onView} planned={next !== null} view={view} />
        <span>
          {plan.kind === "planning"
            ? "planning…"
            : plan.kind === "ready"
              ? next === null && "nothing to change"
              : `${NO_PLAN[plan.kind]}.`}
        </span>
      </div>
      {next === null || shown === "today" ? (
        <CogBoard glance={glance} laid={glance.today} pointed={pointed} />
      ) : (
        <CogBoard
          glance={withPlannedHours(glance, next)}
          laid={next.after}
          pointed={pointed}
          withChanges={shown === "changes"}
        />
      )}
      {(next !== null || staying !== "") && (
        <div className="flex flex-col gap-1 font-mono text-[11px] text-text-dim">
          {next !== null && <p>The plan brings {movesText(glance, next)}.</p>}
          {staying !== "" && <p className="text-warn">{staying}.</p>}
        </div>
      )}
    </div>
  );
};
