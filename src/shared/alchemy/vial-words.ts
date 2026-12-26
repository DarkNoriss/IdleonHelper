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
