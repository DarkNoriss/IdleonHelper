// The page's four rows, one per job of Research Auto, in the order it plays
// them. A row opens to its board. The trip (#408), the buys (#413), the
// Lenses (#411) and the Grid shapes (#415) have their buttons, and each row the
// switch that leaves its job to the player (#420).
import type { ReactNode } from "react";
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import { useTickingAge } from "@/hooks/use-ticking-age";
import type { ResearchJob } from "@/shared/research/due";
import type { ResearchTripState } from "@/types/scripts";
import { type AutoView, investmentOf, NO_AUTO } from "./auto-view";
import { BuyAction, type BuyButton } from "./buy-action";
import { BuyBoard } from "./buy-row";
import { buyRowText } from "./buy-words";
import { DueLine } from "./due-line";
import { dueNow } from "./due-now";
import type { ResearchGlance } from "./glance";
import type { LayoutView } from "./layout-switch";
import { LensBoard } from "./lens-row";
import { lensPlanText } from "./lens-words";
import { LensesAction } from "./lenses-action";
import { MissingObservations } from "./missing-observations";
import { ShapeBoard } from "./shape-row";
import { shapePlanText, shapeText } from "./shape-words";
import { ShapesAction } from "./shapes-action";
import { TripAction } from "./trip-action";
import { type TripNow, tripNow } from "./trip-now";
import type { LensPlanState } from "./use-lens-plan";
import { count, lensName, resetText } from "./words";

export type JobKey = ResearchJob;

const Rolls = ({ glance }: { glance: ResearchGlance }) => {
  const saveAgeMs = useTickingAge(glance.savedAt);
  return (
    <>
      {glance.rollsLeft === null
        ? "Observation rolls left: not in the Save"
        : `${count(glance.rollsLeft, "Observation roll")} left`}
      {" · "}
      {resetText(glance.secondsToReset, saveAgeMs)}
    </>
  );
};

const missingText = ({ level, missing }: ResearchGlance): string =>
  level === null || level < 1
    ? "No Observation is known to be open"
    : missing.length === 0
      ? "Every open Observation is found"
      : `${count(missing.length, "open Observation")} missing: ${missing.map(({ name }) => name).join(", ")}`;

const lensText = ({ lenses }: ResearchGlance): string => {
  const total = [...lenses.values()].reduce((sum, n) => sum + n, 0);
  return total === 0
    ? "No Lens in the Save"
    : `${count(total, "Lens", "Lenses")}: ${[...lenses]
        .map(([kind, n]) => `${n} ${lensName(kind, n)}`)
        .join(", ")}`;
};

const lensPlaces = ({
  observations,
  lensesOnNone,
  lensesWaiting,
}: ResearchGlance) => {
  const used = observations.filter(({ lenses }) => lenses.length > 0).length;
  const beside =
    lensesOnNone === 0
      ? ""
      : ` · ${count(lensesOnNone, "Lens lies", "Lenses lie")} beside every Observation and ${lensesOnNone === 1 ? "earns" : "earn"} nothing`;
  const waiting =
    lensesWaiting === 0
      ? ""
      : ` · ${lensesWaiting} more ${lensesWaiting === 1 ? "waits" : "wait"} for the Research screen to be opened`;
  return `on ${count(used, "Observation")}${beside}${waiting}`;
};

/** What the rows know beside the Save. */
export type Planned = {
  /** The Lens plan, and with it that of the Grid shapes. */
  lenses: LensPlanState;
  /** One choice for every board with a layout. */
  view: LayoutView;
  onView: (view: LayoutView) => void;
};

type Buttons = {
  tripButton: ReactNode;
  buyButton: BuyButton;
  lensesButton: ReactNode;
  shapesButton: ReactNode;
};

type Job = {
  key: JobKey;
  title: string;
  now: (glance: ResearchGlance, planned: Planned) => string;
  more: (glance: ResearchGlance, planned: Planned) => ReactNode;
  /** Its button, with what it would do now. */
  action?: (
    props: {
      glance: ResearchGlance;
      trip: TripNow;
      planned: Planned;
      isInvesting: boolean;
    } & Buttons
  ) => ReactNode;
  board: (glance: ResearchGlance, planned: Planned) => ReactNode;
};

const JOBS: readonly Job[] = [
  {
    key: "observations",
    title: "Observation trip",
    now: missingText,
    more: (glance) => <Rolls glance={glance} />,
    action: ({ trip, tripButton }) => (
      <TripAction button={tripButton} trip={trip} />
    ),
    board: ({ missing }) =>
      missing.length === 0 ? (
        <span className="font-mono text-[11px] text-text-dim">
          nothing to find now
        </span>
      ) : (
        <MissingObservations missing={missing} />
      ),
  },
  {
    key: "buy",
    title: "Grid squares",
    now: (glance, { lenses }) => buyRowText(glance, lenses).now,
    more: (glance, { lenses }) => buyRowText(glance, lenses).more,
    action: ({ planned, buyButton }) => (
      <BuyAction button={buyButton} plan={planned.lenses} />
    ),
    board: (glance, { lenses, view, onView }) => (
      <BuyBoard glance={glance} onView={onView} plan={lenses} view={view} />
    ),
  },
  {
    key: "lenses",
    title: "Lenses",
    now: (glance, { lenses }) =>
      lensPlanText(glance, lenses)?.now ?? lensText(glance),
    more: (glance, { lenses }) => {
      const plan = lensPlanText(glance, lenses);
      if (plan === null) {
        return `${lenses.kind === "planning" ? "planning… · " : ""}${lensPlaces(glance)}`;
      }
      return (
        <>
          <span className="block text-foreground">{plan.more}</span>
          {`now ${lensText(glance)}, ${lensPlaces(glance)}`}
        </>
      );
    },
    action: ({ planned, lensesButton, isInvesting }) => (
      <LensesAction
        button={lensesButton}
        isInvesting={isInvesting}
        plan={planned.lenses}
      />
    ),
    board: (glance, { lenses, view, onView }) => (
      <LensBoard glance={glance} onView={onView} plan={lenses} view={view} />
    ),
  },
  {
    key: "shapes",
    title: "Grid shapes",
    now: (glance, { lenses }) =>
      shapePlanText(glance, lenses)?.now ?? shapeText(glance),
    more: (glance, { lenses }) => {
      const plan = shapePlanText(glance, lenses);
      if (plan === null) {
        return `${lenses.kind === "planning" && glance.shapes.length > 0 ? "planning… · " : ""}each raises the bonus of the Grid squares it touches`;
      }
      return (
        <>
          <span className="block text-foreground">{plan.more}</span>
          {`now ${shapeText(glance)}`}
        </>
      );
    },
    action: ({ glance, planned, shapesButton }) => (
      <ShapesAction
        button={shapesButton}
        glance={glance}
        plan={planned.lenses}
      />
    ),
    board: (glance, { lenses, view, onView }) => (
      <ShapeBoard glance={glance} onView={onView} plan={lenses} view={view} />
    ),
  },
];

/** What the page has from the main process. */
export type MainProps = {
  /** What the last trips saw in the game; null until it is known. */
  seen: ResearchTripState | null;
  /** Research Auto; left out, it was never started. */
  auto?: AutoView;
  /** Starts and stops it. */
  autoButton?: ReactNode;
} & Buttons;

export const Jobs = ({
  glance: saved,
  planned,
  open,
  onOpen,
  seen,
  auto = NO_AUTO,
  ...buttons
}: {
  glance: ResearchGlance;
  planned: Planned;
  open: JobKey | null;
  onOpen: (job: JobKey | null) => void;
} & MainProps) => {
  const saveAgeMs = useTickingAge(saved.receivedAt);
  const now = useTickingAge(0) ?? 0;
  const trip = tripNow(
    saved,
    seen,
    saved.receivedAt === null || saveAgeMs === null
      ? null
      : saved.receivedAt + saveAgeMs
  );
  const glance = { ...saved, rollsLeft: trip.rollsLeft, missing: trip.missing };
  const verdicts = dueNow(glance, planned.lenses, trip, auto, now);
  return (
    <div className="overflow-hidden rounded-[5px] border border-border bg-panel">
      {JOBS.map(({ key, title, now, more, action, board }) => {
        const isOpen = open === key;
        return (
          <section
            className="border-b border-border-soft last:border-b-0"
            data-job={key}
            key={key}
          >
            <button
              aria-expanded={isOpen}
              className="flex w-full items-start gap-2 px-3 py-2.5 text-left font-mono hover:bg-surface"
              onClick={() => onOpen(isOpen ? null : key)}
              type="button"
            >
              <span className="w-3 shrink-0 text-[12px] text-text-muted">
                {isOpen ? "▾" : "▸"}
              </span>
              <span className="w-[130px] shrink-0 text-[12px] text-foreground">
                {title}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] text-foreground">
                  {now(glance, planned)}
                </span>
                <span className="block text-[10.5px] leading-[1.5] text-text-dim">
                  {more(glance, planned)}
                </span>
                <DueLine verdict={verdicts[key]} />
              </span>
            </button>
            <TermCheckbox
              checked={auto.switches[key]}
              className="px-3 pb-2 pl-[33px]"
              label={
                <span className="text-[10.5px] text-text-dim">
                  {auto.switches[key]
                    ? "Research Auto does this"
                    : "you do this: Research Auto takes it as it is"}
                </span>
              }
              onChange={(on) => auto.onSwitch(key, on)}
            />
            {action?.({
              glance,
              trip,
              planned,
              isInvesting: investmentOf(auto) !== null,
              ...buttons,
            })}
            {isOpen && (
              <div className="border-t border-border-soft bg-panel-2/40 px-4 py-3">
                {board(glance, planned)}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
