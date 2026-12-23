// The page's four rows, one per job of Research Auto, in the order it plays
// them. A row opens to its board. The trip (#408) and the Lenses (#411) have
// their buttons; the others, the switches and the gains come with the modes
// after them.
import type { ReactNode } from "react";
import { useTickingAge } from "@/hooks/use-ticking-age";
import type { ResearchTripState } from "@/types/scripts";
import { shapeColor } from "./colors";
import type { ResearchGlance, SquareGlance } from "./glance";
import { GridBoard, GridLegend } from "./grid-board";
import type { LayoutView } from "./layout-switch";
import { LensBoard } from "./lens-row";
import { lensPlanText } from "./lens-words";
import { LensesAction } from "./lenses-action";
import { MissingObservations } from "./missing-observations";
import { TripAction } from "./trip-action";
import { type TripNow, tripNow } from "./trip-now";
import type { LensPlanState } from "./use-lens-plan";
import { count, lensName, resetText, squareAt } from "./words";

export type JobKey = "observations" | "buy" | "lenses" | "shapes";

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

const pointsText = ({ pointsLeft, countedAsZero }: ResearchGlance): string => {
  if (pointsLeft === null) {
    return "Research Points left: not known";
  }
  if (countedAsZero.length === 0) {
    return `${count(pointsLeft, "Research Point")} left`;
  }
  return pointsLeft > 0
    ? `at least ${count(pointsLeft, "Research Point")} left`
    : "Research Points left: not known while bonuses count as 0";
};

const takers = ({ squares }: ResearchGlance): SquareGlance[] =>
  squares.filter(({ takesPoint }) => takesPoint);

/** The game sells no square before the player's first Lens is placed. */
const firstLensToPlace = ({ observations, squares }: ResearchGlance) =>
  observations.every(({ lenses }) => lenses.length === 0) &&
  squares.every(({ level }) => level === 0);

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

const shapeText = ({ shapes }: ResearchGlance): string => {
  const total = (key: "squares" | "expSquares") =>
    shapes.reduce((sum, shape) => sum + shape[key], 0);
  return shapes.length === 0
    ? "No Grid shape yet"
    : `${count(shapes.length, "Grid shape")} on ${count(total("squares"), "Grid square")}, ${count(total("expSquares"), "EXP square")} among them`;
};

const OpenSquares = ({ glance }: { glance: ResearchGlance }) => (
  <div className="grid gap-4 md:grid-cols-[1fr_1.3fr]">
    <ul className="font-mono text-[11px] leading-[1.7] text-text-dim">
      {takers(glance).map(({ index, name, level, maxLevel }) => (
        <li key={index}>
          <span className="inline-block w-8 text-amber">{squareAt(index)}</span>
          <span className="text-foreground">{name}</span> {level}/{maxLevel}
        </li>
      ))}
    </ul>
    <div className="flex flex-col gap-2">
      <GridBoard showOpen squares={glance.squares} />
      <GridLegend showOpen />
    </div>
  </div>
);

const Shapes = ({ glance }: { glance: ResearchGlance }) => (
  <div className="grid gap-4 md:grid-cols-[1fr_1.3fr]">
    <ul className="font-mono text-[11px] leading-[1.7] text-text-dim">
      {glance.shapes.map(({ shape, name, percent, squares, expSquares }) => (
        <li key={shape}>
          <span style={{ color: shapeColor(shape) }}>■</span>{" "}
          <span className="text-foreground">{name}</span> +{percent}% ·{" "}
          {squares === 0
            ? "raises no Grid square"
            : `${count(squares, "Grid square")}, ${count(expSquares, "EXP square")}`}
        </li>
      ))}
    </ul>
    <div className="flex flex-col gap-2">
      <GridBoard squares={glance.squares} />
      <GridLegend />
    </div>
  </div>
);

/** What the rows know beside the Save. */
export type Planned = {
  lenses: LensPlanState;
  /** One choice for every board with a layout. */
  view: LayoutView;
  onView: (view: LayoutView) => void;
};

type Buttons = { tripButton: ReactNode; lensesButton: ReactNode };

type Job = {
  key: JobKey;
  title: string;
  now: (glance: ResearchGlance, planned: Planned) => string;
  more: (glance: ResearchGlance, planned: Planned) => ReactNode;
  /** Its button, with what it would do now. */
  action?: (props: { trip: TripNow; planned: Planned } & Buttons) => ReactNode;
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
    now: (glance) =>
      `${count(takers(glance).length, "Grid square takes", "Grid squares take")} another level`,
    more: (glance) =>
      firstLensToPlace(glance)
        ? `${pointsText(glance)} · the game sells none before the first Lens is placed`
        : pointsText(glance),
    board: (glance) => <OpenSquares glance={glance} />,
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
    action: ({ planned, lensesButton }) => (
      <LensesAction button={lensesButton} plan={planned.lenses} />
    ),
    board: (glance, { lenses, view, onView }) => (
      <LensBoard glance={glance} onView={onView} plan={lenses} view={view} />
    ),
  },
  {
    key: "shapes",
    title: "Grid shapes",
    now: shapeText,
    more: () => "each raises the bonus of the Grid squares it touches",
    board: (glance) => <Shapes glance={glance} />,
  },
];

/** What the page has from the main process. */
export type MainProps = {
  /** What the last trips saw in the game; null until it is known. */
  seen: ResearchTripState | null;
} & Buttons;

export const Jobs = ({
  glance: saved,
  planned,
  open,
  onOpen,
  seen,
  ...buttons
}: {
  glance: ResearchGlance;
  planned: Planned;
  open: JobKey | null;
  onOpen: (job: JobKey | null) => void;
} & MainProps) => {
  const saveAgeMs = useTickingAge(saved.savedAt);
  const trip = tripNow(
    saved,
    seen,
    saved.savedAt === null || saveAgeMs === null
      ? null
      : saved.savedAt + saveAgeMs
  );
  const glance = { ...saved, rollsLeft: trip.rollsLeft, missing: trip.missing };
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
              </span>
            </button>
            {action?.({ trip, planned, ...buttons })}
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
