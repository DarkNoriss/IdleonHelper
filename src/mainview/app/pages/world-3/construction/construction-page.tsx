import { type ReactNode, useState } from "react";
import { Alert } from "@/components/terminal/alert";
import { useMinute } from "@/hooks/use-now";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { fmtAge } from "@/lib/format-age";
import { cn } from "@/lib/utils";
import type { Verdicts } from "@/shared/construction/due";
import type { Rates } from "@/shared/construction/rules";
import { newestCount } from "@/shared/save-lag";
import type { BoardLaying, JewelCogsSeen } from "@/types/scripts";
import type { LayoutView } from "../../world-7/research/layout-switch";
import { AutoPanel, PastCycles } from "./auto-panel";
import { type AutoView, NO_AUTO } from "./auto-view";
import type { Planned } from "./board";
import { CogKinds } from "./cog-kinds";
import { dueNow } from "./due-now";
import { type ConstructionGlance, hasCogs } from "./glance";
import { HuntPanel } from "./hunt-panel";
import { Later } from "./later";
import { LeftToYou } from "./left-to-you";
import { newBoard } from "./plan-words";
import { type RowButtons, type RowKey, Rows } from "./rows";
import { type BoardPlanState, useBoardPlan } from "./use-board-plan";
import { type GlanceState, useGlance } from "./use-glance";
import { amount, RATE_NAMES, timesText } from "./words";

const TILES: readonly [rate: keyof Rates, tone: string][] = [
  ["buildRate", "text-amber"],
  ["constructionExp", "text-info"],
  ["flaggyRate", "text-success"],
];

/** What makes a rate only the least it can be. */
const unknownPart = (
  { atLeast, cogs }: ConstructionGlance,
  rate: keyof Rates
): string | null =>
  !atLeast[rate]
    ? null
    : atLeast.buildRate
      ? "some Cogs cannot be read"
      : cogs.unknown.gemFlaggyRate
        ? "the gem shop's part is unknown"
        : null;

/** How many jobs are due, and of how many that is not known. */
const dueText = (verdicts: Verdicts): string => {
  const all = Object.values(verdicts);
  const due = all.filter((verdict) => verdict.due).length;
  const unknown = all.filter((verdict) => verdict.due === null);
  const waiting = unknown.filter(({ why }) =>
    why.every(({ kind }) => kind === "planning")
  ).length;
  const rest = unknown.length - waiting;
  return [
    due === 0
      ? "No job is due"
      : `${due} of ${all.length} jobs ${due === 1 ? "is" : "are"} due`,
    waiting > 0
      ? `${waiting} ${waiting === 1 ? "waits" : "wait"} for the plan`
      : "",
    rest > 0 ? `of ${rest} it is not known` : "",
  ]
    .filter((part) => part !== "")
    .join(" · ");
};

const Head = ({
  glance,
  verdicts,
  newer,
  plan,
}: {
  glance: ConstructionGlance;
  verdicts: Verdicts;
  newer: boolean;
  plan: BoardPlanState;
}) => {
  const age = useTickingAge(glance.savedAt);
  const next = newBoard(plan);
  return (
    <section className="rounded-[5px] border border-border bg-panel p-3 font-mono">
      <div className="mb-2 text-[12px] text-foreground" data-due-count="">
        {dueText(verdicts)}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {TILES.map(([rate, tone]) => {
          const missing = unknownPart(glance, rate);
          return (
            <div
              className="rounded-[4px] border border-border-soft bg-panel-2 px-2.5 py-1.5"
              data-rate={rate}
              key={rate}
            >
              <div className="text-[10px] text-text-dim">
                {RATE_NAMES[rate]}, per hour
              </div>
              <div className={cn("text-[15px] font-bold", tone)}>
                {missing !== null && (
                  <span className="text-[11px] font-normal">at least </span>
                )}
                {amount(glance.today.rates[rate])}
              </div>
              {missing !== null && (
                <div className="text-[10px] text-text-dim">{missing}</div>
              )}
              {next !== null ? (
                <div className="text-[10.5px] text-foreground">
                  {amount(next.planned[rate])} with the plan
                  {next.now[rate] > 0 &&
                    `, ${timesText(next.now[rate], next.planned[rate])}`}
                </div>
              ) : (
                plan.kind === "planning" && (
                  <div className="text-[10.5px] text-text-dim">
                    with the plan: planning…
                  </div>
                )
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-[10.5px] text-text-dim">
        {age === null
          ? "as of the Save, age unknown"
          : `as of the Save, written ${fmtAge(Math.max(0, age))} by the game's clock`}
        {newer && " · reading a newer one…"}
      </div>
    </section>
  );
};

const LOCKED =
  "The character played last has not opened the way to World 3 yet, the portal out of World 2's town, and the Codex opens Construction only after that";

const MESSAGES: Record<Exclude<GlanceState["kind"], "ready">, string> = {
  "no-save": "no Save yet: sign in to sync one",
  reading: "reading Construction from the Save…",
  failed: "Construction could not be read from this Save",
  "no-construction": "this Save holds no Construction",
};

/** The Save's glance with the Jewel Cogs that the `collect` mode saw since. */
const glanceWithSeen = (
  glance: ConstructionGlance,
  seen: JewelCogsSeen | null
): ConstructionGlance => {
  const { due, jobs } = glance;
  const jewelCogsLeft = newestCount(seen, {
    left: jobs.collect.jewelCogsLeft,
    at: due.receivedAt,
  });
  return {
    ...glance,
    jobs: { ...jobs, collect: { ...jobs.collect, jewelCogsLeft } },
    due: { ...due, collect: { ...due.collect, jewelCogsLeft } },
  };
};

/** Whether there is nothing to show but why Construction is locked. */
const isLocked = (glance: ConstructionGlance): boolean =>
  glance.open === false && !hasCogs(glance);

/** The Construction page of a state; `opened` is the row open at first,
 *  `viewed` the board it shows then and `pointed` the place there whose words
 *  show. */
export const ConstructionView = ({
  state,
  plan,
  goal,
  onGoal,
  opened = "board",
  viewed = "changes",
  pointed = null,
  buttons,
  jewelCogsSeen = null,
  laying = null,
  auto = NO_AUTO,
  autoButton,
  huntButton,
  now,
}: {
  /** Construction Auto; left out, it was never started. */
  auto?: AutoView;
  /** Its start and stop. */
  autoButton?: ReactNode;
  /** The Cog hunt's. */
  huntButton?: ReactNode;
  state: GlanceState;
  /** By our clock. */
  now: number;
  plan: BoardPlanState;
  viewed?: LayoutView;
  opened?: RowKey | null;
  pointed?: number | null;
  buttons?: RowButtons;
  jewelCogsSeen?: JewelCogsSeen | null;
  laying?: BoardLaying | null;
} & Pick<Planned, "goal" | "onGoal">) => {
  const [open, setOpen] = useState<RowKey | null>(opened);
  const [view, setView] = useState<LayoutView>(viewed);
  if (state.kind !== "ready") {
    return (
      <>
        <Alert className="mb-0">{MESSAGES[state.kind]}</Alert>
        <CogKinds />
      </>
    );
  }
  const { newer } = state;
  const glance = glanceWithSeen(state.glance, jewelCogsSeen);
  if (isLocked(glance)) {
    return (
      <>
        <Alert className="mb-0">Construction is locked. {LOCKED}.</Alert>
        <CogKinds />
      </>
    );
  }
  const { later, verdicts } = dueNow(glance, plan, now, auto);
  return (
    <>
      <AutoPanel auto={auto} button={autoButton} />
      <Head glance={glance} newer={newer} plan={plan} verdicts={verdicts} />
      {glance.open !== true && (
        <Alert className="mb-0" tone="warn">
          {glance.open === null
            ? "The Save does not say whether Construction is open to the character played last"
            : LOCKED}
          .
        </Alert>
      )}
      <LeftToYou glance={glance} />
      <Rows
        auto={auto}
        buttons={buttons}
        glance={glance}
        onOpen={setOpen}
        open={open}
        planned={{
          plan,
          goal,
          onGoal,
          flagsStay: !auto.switches.flags,
          view,
          onView: setView,
          laying,
        }}
        pointed={pointed}
        verdicts={verdicts}
      />
      <HuntPanel button={huntButton} hunt={auto.hunt} />
      <Later
        events={later}
        isPlanning={
          plan.kind === "planning" && glance.due.flags.opening.length > 0
        }
        next={auto.isOn ? (auto.state?.next ?? null) : null}
        now={now}
      />
      <PastCycles sessions={auto.sessions} />
      <CogKinds />
    </>
  );
};

/** The Construction page of a Save's text; "" for no Save. */
export const ConstructionPage = ({
  rawJson,
  goal,
  onGoal,
  buttons,
  jewelCogsSeen,
  trimmedSeen = null,
  laying,
  auto = NO_AUTO,
  autoButton,
  huntButton,
}: {
  rawJson: string;
  auto?: AutoView;
  autoButton?: ReactNode;
  huntButton?: ReactNode;
  buttons?: RowButtons;
  jewelCogsSeen: JewelCogsSeen | null;
  /** The Trimmed slots as the screen last showed them. */
  trimmedSeen?: number | null;
  laying: BoardLaying | null;
} & Pick<Planned, "goal" | "onGoal">) => {
  const now = useMinute();
  const state = useGlance(rawJson, trimmedSeen);
  const plan = useBoardPlan(
    state.kind === "ready" && !isLocked(state.glance) ? state.rawJson : null,
    goal,
    !auto.switches.flags
  );
  return (
    <ConstructionView
      auto={auto}
      autoButton={autoButton}
      buttons={buttons}
      goal={goal}
      huntButton={huntButton}
      jewelCogsSeen={jewelCogsSeen}
      laying={laying}
      now={now}
      onGoal={onGoal}
      plan={plan}
      state={state}
    />
  );
};
