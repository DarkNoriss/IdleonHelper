// The Research page's words for the Lens plan.
import type { LensPlan } from "@/shared/research/lens-plan";
import type { LensAnswer } from "@/shared/research/plan";
import type { PlacedLens } from "@/shared/research/rules";
import type { ResearchGlance } from "./glance";
import { arrivalsOf } from "./lens-changes";
import type { LensPlanState } from "./use-lens-plan";
import { count, percentText } from "./words";

/** A gain as the page gives it; from nothing there is no percent. */
export const gainText = (
  gain: number | null,
  estimate: boolean,
  decimals = 1
): string =>
  gain === null
    ? "from nothing"
    : `${percentText(gain, decimals)} EXP${estimate ? " (estimate)" : ""}`;

/** Today's gain rests on what one Kaleidoscope adds alone; that over 30 days
 *  also on the Additive part, a guess until a Run measures it (ADR 0051). */
const gainsText = (
  { atOnce }: LensPlan,
  in30Days: number | null,
  { missing, additiveMeasured }: LensAnswer
): string =>
  `at once ${gainText(atOnce, missing.length > 0)} · in 30 days ${gainText(in30Days, !additiveMeasured || missing.length > 0)}`;

const list = (names: readonly string[]): string =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

export const whyText = (
  before: readonly PlacedLens[],
  { lenses, atOnce }: LensPlan
): string => {
  const raised = arrivalsOf(before, lenses, "opticalMonocle");
  const glasses = arrivalsOf(before, lenses, "magnifyingGlass");
  const kaleidoscopes = arrivalsOf(before, lenses, "kaleidoscope");
  const parts = [
    raised.length > 0
      ? `Optical Monocles go to ${list(raised)}, where more Insight is worth most over 30 days`
      : "",
    glasses.length > 0 ? `Magnifying Glasses go to ${list(glasses)}` : "",
    kaleidoscopes.length > 0
      ? `Kaleidoscopes go to ${list(kaleidoscopes)}, to strengthen the Lenses beside them`
      : "",
    atOnce !== null && atOnce < 0
      ? "EXP per hour is lower at first on purpose: the Insight pays it back later"
      : "",
  ];
  return parts.filter((part) => part !== "").join(". ");
};

/** The row's own lines, or null while there is no plan to speak of. */
export const lensPlanText = (
  { lenses, observations }: ResearchGlance,
  plan: LensPlanState
): { now: string; more: string } | null => {
  const total = [...lenses.values()].reduce((sum, n) => sum + n, 0);
  if (plan.kind !== "ready" || total === 0) {
    return null;
  }
  const { invest, in30Days } = plan.answer;
  return invest.moves === 0
    ? {
        now: "Every Lens stays",
        more: observations.some(({ found, open }) => found && open)
          ? "no other layout is worth 0.1% more over the next 30 days"
          : "no Observation found is open, so there is no place for one",
      }
    : {
        now: `Move ${invest.moves} of ${count(total, "Lens", "Lenses")}`,
        more: gainsText(invest, in30Days.invest, plan.answer),
      };
};

/** How the one-use `lenses` mode differs, and what it gives. */
export const onceText = (answer: LensAnswer): string => {
  const { once, in30Days } = answer;
  return once.moves === 0
    ? "Placed only once, every Lens stays: no layout earns 0.1% more without lowering today's EXP per hour"
    : `Placed only once, ${count(once.moves, "Lens moves", "Lenses move")} instead: today's EXP per hour never drops, and only the Optical Monocles are placed for later. ${gainsText(once, in30Days.once, answer)}, if left alone`;
};
