import type {
  BlockButton,
  BlockReason,
  FreezeActivity,
  NoProofCause,
} from "@/shared/freeze";
import { clock } from "./clock";

export const BUTTON_TEXT: Record<BlockButton, string> = {
  "look-now": "look now",
  "go-on": "go on with this character",
};

const NO_PROOF_TEXT: Record<NoProofCause, string> = {
  "local-save": "its save on this PC cannot be read",
  "no-character": "no character was in play since it started",
  "main-menu": "it shows the main menu",
};

const reasonText = (reason: BlockReason): string => {
  switch (reason.kind) {
    case "frozen":
      return `the game is frozen since ${clock(reason.since)}; restart it yourself`;
    case "no-proof":
      return `the game may be frozen, the app cannot be sure (${NO_PROOF_TEXT[reason.because]}); restart it yourself`;
    case "other-character":
      return `another character is in play than the one the game froze with${reason.frozeWith === null ? "" : ` (${reason.frozeWith})`}`;
  }
};

/** The dock's line for what the app is doing about a frozen game (#480). */
export const activityLine = (activity: FreezeActivity): string => {
  if (activity.kind === "checking") {
    return [
      "the game looks frozen",
      "checking",
      `picture still since ${clock(activity.since)}`,
      `up to ${Math.ceil(activity.limitMs / 60_000)} min`,
    ].join(" · ");
  }
  const { reason, nextLookAt } = activity;
  return [
    "queue blocked",
    reasonText(reason),
    nextLookAt === null ? "looking" : `next look ${clock(nextLookAt)}`,
  ].join(" · ");
};

/** The word on the dashboard's engine tile. */
export const engineTile = (
  activity: FreezeActivity | null,
  isRunning: boolean
): string => activity?.kind ?? (isRunning ? "running" : "idle");
