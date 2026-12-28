import type { LensKind } from "@/types/research";
/**
 * The Dashboard alerts of Research (#791, #792, ADR 0113), from a look at the
 * Save. Pure and cheap: the main process may ask it at any time.
 */
import type {
  DashboardAlert,
  DashboardNote,
  ScriptRun,
} from "../dashboard-alerts";
import type { ResearchJob } from "./due";
import { JOB_LABELS } from "./job-labels";
import type { ResearchLook } from "./look";
import { OBSERVATIONS } from "./tables";
import { LAYOUT_PARTS, type LayoutPart } from "./week-plan";

/** The layout alert is raised at this gain over 7 days. */
export const RAISED_FROM = 0.02;
/** Raised, it stands until the gain is below this: the gain goes up and down
 *  from one Save to the next. */
export const STANDS_FROM = 0.01;

/** When the last input was sent that each alert's Runs send; 0 for none. */
export type SentAt = {
  buy: number;
  observations: number;
  layout: number;
};

const run = (job: ResearchJob): ScriptRun => ({
  scriptId: "world7.research.research",
  args: [job],
});

const startText = (jobs: readonly ResearchJob[]): string =>
  `Start ${jobs.map((job) => `"${JOB_LABELS[job]}"`).join(", then ")}.`;

const count = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

const pointsAlert = ({
  count: points,
  isLeast,
}: NonNullable<ResearchLook["points"]>): DashboardAlert => ({
  id: "research.points",
  title: "Research Points to spend",
  text: `${isLeast ? "At least " : ""}${count(points, "Research Point")} left, and a Grid square can take one. ${startText(["buy"])}`,
  page: "world7/research",
  runs: [run("buy")],
});

const observationsAlert = ({
  rolls,
  reachable,
}: NonNullable<ResearchLook["observations"]>): DashboardAlert => ({
  id: "research.observations",
  title: "Observation rolls left",
  text: `${count(rolls, "roll")} left today, and the way is open to ${reachable.map((o) => OBSERVATIONS[o]?.name).join(", ")}. ${startText(["observations"])}`,
  page: "world7/research",
  runs: [run("observations")],
});

const PART_NAMES: Record<LayoutPart, string> = {
  lenses: "Lenses",
  shapes: "Grid shapes",
};

const KIND_NAMES: Record<LensKind, string> = {
  magnifyingGlass: "Magnifying Glass",
  opticalMonocle: "Optical Monocle",
  kaleidoscope: "Kaleidoscope",
};

/** A **Loose Lens** earns nothing, so it is told whatever its place gains. */
const looseAlert = (loose: readonly LensKind[]): DashboardAlert => ({
  id: "research.layout",
  title: "Lenses need a move",
  text: `${loose
    .map(
      (kind) => `${kind === "opticalMonocle" ? "An" : "A"} ${KIND_NAMES[kind]}`
    )
    .join(
      " and "
    )} ${loose.length === 1 ? "lies" : "lie"} on no Observation and ${loose.length === 1 ? "earns" : "earn"} nothing. ${startText(["lenses"])}`,
  page: "world7/research",
  runs: [run("lenses")],
});

const layoutAlert = ({
  gain,
  order,
}: NonNullable<ResearchLook["layout"]>): DashboardAlert => {
  const names = LAYOUT_PARTS.filter((part) => order.includes(part))
    .map((part) => PART_NAMES[part])
    .join(" and ");
  const [first, ...others] = order;
  return {
    id: "research.layout",
    title: `${names} need a move`,
    text: `${gain === null ? "Another layout earns Research EXP, the present one none" : `Another layout earns ${(gain * 100).toFixed(1)}% more Research EXP over the next 7 days (an estimate)`}. ${startText(order)}`,
    page: "world7/research",
    runs: [run(first!), ...others.map(run)],
  };
};

/** What only the player can do. A note names no Run, so whoever starts Scripts
 *  from the alerts has nothing to try again and again. */
export const researchNotes = ({ outOfReach }: ResearchLook): DashboardNote[] =>
  outOfReach.length === 0
    ? []
    : [
        {
          id: "research.lens-outside",
          text: `${outOfReach
            .map(
              ({ kind, x, y }) =>
                `A ${KIND_NAMES[kind]} at ${Math.round(x)}, ${Math.round(y)}`
            )
            .join(
              " and "
            )} ${outOfReach.length === 1 ? "lies" : "lie"} outside the Lens panel, where no Script can take ${outOfReach.length === 1 ? "it. Move it" : "them. Move them"} by hand on the Research screen.`,
          page: "world7/research",
        },
      ];

/** Whether the layout alert is up for its gain, by whether it was. One for a
 *  **Loose Lens** is up as long as that lies loose. */
export const isLayoutRaised = (
  { layout }: ResearchLook,
  stood: boolean
): boolean =>
  layout !== null &&
  (layout.gain === null || layout.gain >= (stood ? STANDS_FROM : RAISED_FROM));

/** The alerts to show; `layoutStands` is what `isLayoutRaised` said. */
export const researchAlerts = (
  look: ResearchLook,
  {
    isShown,
    layoutStands,
  }: {
    /** Whether the Save shows all that the Runs of an alert sent. */
    isShown: (of: keyof SentAt) => boolean;
    layoutStands: boolean;
  }
): DashboardAlert[] => {
  const { points, layout, loose, observations } = look;
  const better = layoutStands ? layout : null;
  /** The way to a better layout places a Loose Lens too, but not one of the
   *  Grid shapes alone. */
  const layoutNow = (): DashboardAlert[] => {
    if (loose.length > 0 && !better?.order.includes("lenses")) {
      return [looseAlert(loose)];
    }
    return better === null ? [] : [layoutAlert(better)];
  };
  return [
    ...(points !== null && isShown("buy") ? [pointsAlert(points)] : []),
    ...(isShown("layout") ? layoutNow() : []),
    ...(observations !== null && isShown("observations")
      ? [observationsAlert(observations)]
      : []),
  ];
};
