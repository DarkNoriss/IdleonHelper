import {
  type BlockButton,
  type BlockedQueue,
  type FreezeActivity,
  type NoProofCause,
  RESTART_STEPS,
  type RestartFailure,
  type RestartStep,
} from "@/shared/freeze";
import type { EngineState } from "@/types/scripts";
import { clock, elapsed } from "./clock";

export const BUTTON_TEXT: Record<BlockButton, string> = {
  "try-now": "try now",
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
    "its picture changed since the check, so the app does not close it; restart it yourself",
  "no-picture": "its window shows no picture; is it minimized?",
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

const GIVEN_UP = "the app no longer tries by itself";

const reasonText = ({ reason, buttons }: BlockedQueue): string => {
  /** What lets the app do it: the switch, or the button while that is on. */
  const orLetIt = (again: string): string => {
    if (!("canRestart" in reason && reason.canRestart)) {
      return "";
    }
    return buttons.includes("try-now")
      ? `press "${BUTTON_TEXT["try-now"]}", or `
      : `turn "${SWITCH_TEXT}" on${again}, or `;
  };
  switch (reason.kind) {
    case "frozen":
      return `the game is frozen since ${clock(reason.since)}; ${orLetIt("")}restart it yourself`;
    case "stopped":
      return `the game restart was stopped and the game is ${reason.game === "closed" ? "closed" : "starting or on its main menu"}; ${orLetIt(" again")}bring it back in play yourself`;
    case "frozen-again":
      return `the game froze ${reason.times} times in a row, now since ${clock(reason.since)}; the app waits an hour before it restarts it again`;
    case "tries-used":
      return `${GIVEN_UP}, after ${reason.tries} more tries; the last failed at ${stepText(reason.step)}; ${FAILURE_TEXT[reason.because]}; bring the game back in play`;
    case "closes-used":
      return `${GIVEN_UP}: it closed the game ${reason.closes} times and no character came in play; bring the game back in play`;
    case "step-failed":
      return `the game restart failed at ${stepText(reason.step)}; ${FAILURE_TEXT[reason.because]}`;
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

/** What comes next by itself; the looks go on before a planned try too. */
const nextText = ({ nextTryAt, nextLookAt }: BlockedQueue): string => {
  if (nextTryAt !== null) {
    return `next try ${clock(nextTryAt)}`;
  }
  return nextLookAt === null ? "looking" : `next look ${clock(nextLookAt)}`;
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
  return ["queue blocked", reasonText(activity), nextText(activity)].join(
    " · "
  );
};

/** The word on the dashboard's engine tile. */
export const engineTile = (
  activity: FreezeActivity | null,
  engineState: EngineState
): string => activity?.kind ?? engineState;
