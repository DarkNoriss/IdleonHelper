import {
  type BlockButton,
  type BlockReason,
  type FreezeActivity,
  type NoProofCause,
  RESTART_STEPS,
  type RestartFailure,
  type RestartStep,
} from "@/shared/freeze";
import { clock, elapsed } from "./clock";

export const BUTTON_TEXT: Record<BlockButton, string> = {
  "look-now": "look now",
  "go-on": "go on with this character",
};

const NO_PROOF_TEXT: Record<NoProofCause, string> = {
  "local-save": "its save on this PC cannot be read",
  "no-character": "no character was in play since it started",
  "main-menu": "it shows the main menu",
};

/** The switch in the dock's header (#480). */
export const SWITCH_TEXT = "restart a frozen game";

const STEP_TEXT: Record<RestartStep, string> = {
  closing: "closing",
  starting: "starting",
  picking: "picking the character",
  "in-play": "back in play",
};

const stepText = (step: RestartStep): string =>
  `step ${RESTART_STEPS.indexOf(step) + 1} of ${RESTART_STEPS.length}: ${STEP_TEXT[step]}`;

/** What went wrong, and what the player can do about it. */
const FAILURE_TEXT: Record<RestartFailure, string> = {
  "steam-missing": "Steam is not installed; start the game yourself",
  "no-rights":
    "the game runs as administrator and the app does not; restart it yourself",
  "not-closed": "the game did not close; end it in the Task Manager",
  "other-frame":
    "its picture changed just before the close; look at the game yourself",
  "no-picture": "its window shows no picture; is it minimized?",
  "closes-used": "the app closed it as often as it may; restart it yourself",
  "no-process": "Steam did not start the game; look at Steam",
  "no-window": "the game showed no window; look at Steam",
  "already-running":
    "a process of the game has no window; end it in the Task Manager",
  "no-main-menu": "its main menu did not come; look at the game",
  "no-pick": "no character could be picked; pick it and press Play",
  "play-dead": "Play did nothing; look at the game",
  "not-in-play": "no character came in play; look at the game",
  unknown: "look at the game; the log says more",
};

const named = (name: string | null): string =>
  name === null ? "the character the game froze with" : name;

const reasonText = (reason: BlockReason): string => {
  switch (reason.kind) {
    case "frozen":
      return `the game is frozen since ${clock(reason.since)}; ${reason.canRestart ? `turn "${SWITCH_TEXT}" on, or ` : ""}restart it yourself`;
    case "stopped":
      return `the restart was stopped and the game is ${reason.game === "closed" ? "closed" : "starting or on its main menu"}; ${reason.canRestart ? `turn "${SWITCH_TEXT}" on again, or ` : ""}bring it back in play yourself`;
    case "step-failed":
      return `the restart failed at ${stepText(reason.step)}; ${FAILURE_TEXT[reason.because]}`;
    case "name-not-found":
      return `the main menu does not show the right character; pick ${named(reason.frozeWith)} and press Play`;
    case "left-to-player":
      return `the frozen game is gone and the app leaves the rest to you; bring ${named(reason.frozeWith)} back in play`;
    case "no-proof":
      return `the game may be frozen, the app cannot be sure (${NO_PROOF_TEXT[reason.because]}); restart it yourself`;
    case "other-character":
      return `another character is in play than the one the game froze with${reason.frozeWith === null ? "" : ` (${reason.frozeWith})`}`;
  }
};

/** The dock's line for what the app is doing about a frozen game (#480). */
export const activityLine = (activity: FreezeActivity, now: number): string => {
  if (activity.kind === "restarting") {
    return [
      "restarting the game",
      stepText(activity.step),
      elapsed(now - activity.startedAt),
    ].join(" · ");
  }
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
