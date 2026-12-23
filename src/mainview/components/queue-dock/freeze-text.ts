import type { BlockButton, BlockReason, FreezeActivity } from "@/shared/freeze";
import { clock } from "./clock";

export const BUTTON_TEXT: Record<BlockButton, string> = {
  "look-now": "look now",
};

const reasonText = (reason: BlockReason): string => {
  switch (reason.kind) {
    case "frozen":
      return `the game is frozen since ${clock(reason.since)}; restart it yourself`;
    case "no-proof":
      return "the game may be frozen, the app cannot be sure; restart it yourself";
  }
};

/** The dock's line for what the app is doing about a frozen game (#480). */
export const activityLine = ({ reason, nextLookAt }: FreezeActivity): string =>
  [
    "queue blocked",
    reasonText(reason),
    nextLookAt === null ? "looking" : `next look ${clock(nextLookAt)}`,
  ].join(" · ");

/** The word on the dashboard's engine tile. */
export const engineTile = (
  activity: FreezeActivity | null,
  isRunning: boolean
): string => activity?.kind ?? (isRunning ? "running" : "idle");
