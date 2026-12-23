// The page's four rows, one per job of Research Auto, in the order it plays
// them. A row opens to its board. The on/off switches and the buttons come
// with the Script (#408 and later).
import type { ReactNode } from "react";
import { useTickingAge } from "@/hooks/use-ticking-age";
import type { ResearchJob } from "@/shared/research/due";
import { BuyBoard } from "./buy-row";
import { buyRowText } from "./buy-words";
import { DueLine } from "./due-line";
import { dueNow } from "./due-now";
import type { ResearchGlance } from "./glance";
import type { LayoutView } from "./layout-switch";
import { LensBoard } from "./lens-row";
import { lensPlanText } from "./lens-words";
import { MissingObservations } from "./missing-observations";
import { ShapeBoard } from "./shape-row";
import { shapePlanText, shapeText } from "./shape-words";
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

type Job = {
  key: JobKey;
  title: string;
  now: (glance: ResearchGlance, planned: Planned) => string;
  more: (glance: ResearchGlance, planned: Planned) => ReactNode;
  board: (glance: ResearchGlance, planned: Planned) => ReactNode;
};

const JOBS: readonly Job[] = [
  {
    key: "observations",
    title: "Observation trip",
    now: missingText,
    more: (glance) => <Rolls glance={glance} />,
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
    board: (glance, { lenses, view, onView }) => (
      <ShapeBoard glance={glance} onView={onView} plan={lenses} view={view} />
    ),
  },
];

export const Jobs = ({
  glance,
  planned,
  open,
  onOpen,
}: {
  glance: ResearchGlance;
  planned: Planned;
  open: JobKey | null;
  onOpen: (job: JobKey | null) => void;
}) => {
  const verdicts = dueNow(glance, planned.lenses);
  return (
    <div className="overflow-hidden rounded-[5px] border border-border bg-panel">
      {JOBS.map(({ key, title, now, more, board }) => {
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
