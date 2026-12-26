/** Why a Vial gets no more levels, as the player reads it on the page and in
 *  the log. */
import type { VialNotPaid, VialPlan } from "./vial-jobs";

export const VIALS_BECAUSE: Record<NonNullable<VialPlan["because"]>, string> = {
  allHighest: "every Vial found is at 13",
  noneFound: "no Vial is found yet",
  levelsUnread: "the Save does not say the level of every Vial",
  notPayable: "none to buy",
};

export const VIAL_NOT_PAID: Record<VialNotPaid["why"], string> = {
  tooLittleMaterial: "too little of its item",
  stackNotCounted:
    "open the storage once, so that the game counts the stack first",
  unknown: "the Save does not say enough",
  tooLittleLiquid: "too little liquid",
  skipped: "skipped by you",
};

/** Why no Vial level comes next. */
export const whyNoVial = ({ because, notPaid }: VialPlan): string => {
  if (because !== null && because !== "notPayable") {
    return VIALS_BECAUSE[because];
  }
  const counts = new Map<VialNotPaid["why"], number>();
  for (const { why } of notPaid) {
    counts.set(why, (counts.get(why) ?? 0) + 1);
  }
  const [most] = [...counts].sort(([, a], [, b]) => b - a);
  return most
    ? `${VIALS_BECAUSE.notPayable}, most often: ${VIAL_NOT_PAID[most[0]]}`
    : VIALS_BECAUSE.notPayable;
};

/** Whether the Save says too little of some Vials. */
export const areVialsUnknown = ({ state, notPaid }: VialPlan): boolean =>
  state === "unknown" || notPaid.some(({ why }) => why === "unknown");
