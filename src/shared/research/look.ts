/**
 * What there is to do in Research by a Save, for the Dashboard alerts (#791,
 * #792, ADR 0113). The best layout alone takes seconds, so it belongs in a
 * worker (ADR 0014).
 */
import { parseResearch } from "@/parsers/research";
import { parseWhereabouts } from "@/parsers/whereabouts";
import type { RawJson } from "@/types/raw-json";
import type { Lens, LensKind } from "@/types/research";
import type { ResearchHiddenPoints, ResearchTripState } from "@/types/scripts";
import type { Whereabouts } from "@/types/whereabouts";
import { planBuys, pointsToSpend } from "./buy-plan";
import { wasLensPlaced } from "./due";
import {
  planAskOf,
  researchDueNow,
  type SavedResearch,
  savedResearch,
  seenNow,
} from "./due-now";
import { isOutOfReach, middleOf } from "./lens-moves";
import { PLAN_MULTIPLIER } from "./lens-plan";
import { owned } from "./rules";
import { canGetToDesk } from "./trip";
import { type LayoutPart, planWeek } from "./week-plan";

/** What the Scripts saw in the game and a Save does not say. */
export type ResearchSeen = {
  hidden: ResearchHiddenPoints | null;
  trip: ResearchTripState | null;
};

/** Each part is null when there is nothing to do, and when it is not known. */
export type ResearchLook = {
  /** null when the Save does not say. */
  character: number | null;
  /** Research Points that a Grid square can take. */
  points: { count: number; isLeast: boolean } | null;
  /** Missing Observations that a trip can go for, the lowest roll first. */
  observations: { rolls: number; reachable: readonly number[] } | null;
  /** The best layout, when it is not the present one, however little it gains
   *  over the 7 days; `gain` is null when nothing is earned without it. */
  layout: { gain: number | null; order: readonly LayoutPart[] } | null;
  /** Lenses on no Observation that the `lenses` job can place. */
  loose: readonly LensKind[];
  /** Lenses that no Script can move, with their middle on the Frame. */
  outOfReach: readonly { kind: LensKind; x: number; y: number }[];
};

export type ResearchLookRequest = {
  job: "look";
  /** The Save's text: parsing it is work for the worker. */
  text: string;
  /** When the app got it, by our clock. */
  receivedAt: number;
  now: number;
  seen: ResearchSeen;
};

const NOTHING: ResearchLook = {
  character: null,
  points: null,
  observations: null,
  layout: null,
  outOfReach: [],
  loose: [],
};

/** The look at a Save that is parsed. */
export const lookAt = (
  save: SavedResearch,
  whereabouts: Whereabouts | null,
  { hidden, trip }: ResearchSeen,
  now: number
): ResearchLook => {
  const ask = planAskOf(save, hidden);
  if (save.saved === null || ask === null) {
    return NOTHING;
  }
  const { account, character } = save.saved;
  const due = researchDueNow(
    save,
    "failed",
    seenNow(save, trip, now),
    hidden
  ).observations;
  // The other three jobs work in the World 7 town.
  const isTownOpen = whereabouts !== null && canGetToDesk(whereabouts);

  const pointsNow = (): ResearchLook["points"] => {
    const count = pointsToSpend(account, ask.hiddenPoints);
    if (!count || !isTownOpen || !wasLensPlaced(account)) {
      return null;
    }
    const { buys } = planBuys({
      ...ask,
      multiplier: PLAN_MULTIPLIER,
      points: 1,
    });
    return buys.length === 0
      ? null
      : {
          count,
          isLeast:
            ask.hiddenPoints === null && owned(account).missing.length > 0,
        };
  };
  const layoutNow = (): Pick<ResearchLook, "layout" | "loose"> => {
    if (!isTownOpen) {
      return { layout: null, loose: [] };
    }
    const {
      whole: { order, in7Days },
      lenses: planned,
    } = planWeek({ ...ask, multiplier: PLAN_MULTIPLIER });
    // As many of a kind as have a free place, by the plan of the `lenses` job.
    const still = planned.lenses
      .filter(({ observation }) => observation === null)
      .map(({ kind }) => kind);
    const loose = account.lenses.flatMap(({ kind, observation }) => {
      if (kind === null || observation !== null) {
        return [];
      }
      const at = still.indexOf(kind);
      if (at >= 0) {
        still.splice(at, 1);
        return [];
      }
      return [kind];
    });
    return {
      layout: order.length === 0 ? null : { gain: in7Days, order },
      loose,
    };
  };
  return {
    character,
    points: pointsNow(),
    observations:
      due.due === true && due.why.kind === "trip"
        ? { rolls: due.why.rolls, reachable: due.why.observations }
        : null,
    ...layoutNow(),
    outOfReach: account.lenses.flatMap((lens) =>
      lens.kind !== null && isOutOfReach(lens)
        ? [{ kind: lens.kind, ...middleOf([lens as Lens], 0) }]
        : []
    ),
  };
};

export const researchLook = ({
  text,
  receivedAt,
  now,
  seen,
}: ResearchLookRequest): ResearchLook => {
  const save = JSON.parse(text) as RawJson;
  const research = parseResearch(save);
  if (research === null) {
    return NOTHING;
  }
  const whereabouts = parseWhereabouts(save);
  return lookAt(
    savedResearch(research, whereabouts, receivedAt),
    whereabouts,
    seen,
    now
  );
};
