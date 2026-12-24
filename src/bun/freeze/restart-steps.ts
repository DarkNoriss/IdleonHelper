// The steps of a Game restart (CONTEXT.md, #460, #461): close the Frozen game
// of the proof, start it through Steam, pick the character, see it in play. A
// try goes on from wherever the game stands, so the same call takes up a
// restart that was stopped or failed before. When there may be a try is not
// decided here: see `game-restart.ts`.
//
// A game the player started is never closed, clicked or resized.

import { errorMessage } from "../../shared/error-message";
import type { RestartFailure, RestartStep } from "../../shared/freeze";
import type {
  GameControl,
  GameProcess,
  StillPicture,
} from "../game/game-control";
import type { GameRun } from "../game/game-run";
import { GameError, isCancellation } from "../game/protocol";
import { delay } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import { isSameStart } from "./blocked-look";
import { lookInPlay } from "./in-play";
import { compareInBar, type KeptCharacter } from "./kept-character";
import { pickCharacter } from "./pick-character";
import { isInPlayAtPlace } from "./place-in-play";
import type { BackInPlay } from "./queue-block";

const SECOND_MS = 1000;
/** The close and the start have their limits in the backend; these are the
 *  others, all proposals of #460. */
const WINDOW_WITHIN_MS = 30 * SECOND_MS;
const MAIN_MENU_WITHIN_MS = 180 * SECOND_MS;
const IN_PLAY_WITHIN_MS = 60 * SECOND_MS;
/** A new window stays black until it is resized once (#458). */
const RESIZE_EVERY_MS = 10 * SECOND_MS;
const LOOK_MS = SECOND_MS;
/** In one Game restart, the Frozen game included. */
const MAX_CLOSES = 3;

/** One Game restart from its proof to its end, over all its tries. */
export type RestartProgress = {
  /** The last look of the proof: the only game and Frame that may be closed. */
  readonly proven: StillPicture;
  readonly character: KeptCharacter & {
    readonly place: NonNullable<KeptCharacter["place"]>;
  };
  closes: number;
  /** The app closed the game, so the app may start it. */
  mayStart: boolean;
  /** Steam was asked and no game came yet: one that comes is the app's. */
  isStartOpen: boolean;
  /** The start of the game the app made; null when there is none. */
  own: GameProcess | null;
  /** The backend is closing the game right now. */
  isClosing: boolean;
};

export const newRestartProgress = (
  proof: Pick<RestartProgress, "proven" | "character">
): RestartProgress => ({
  ...proof,
  closes: 0,
  mayStart: false,
  isStartOpen: false,
  own: null,
  isClosing: false,
});

export type RestartEnd =
  | { kind: "back"; back: BackInPlay }
  /** Another character is in play, or it is not sure who is. */
  | { kind: "other-character" }
  | { kind: "name-not-found" }
  /** There is no game that the app may close, start or click. */
  | { kind: "left-to-player" }
  | { kind: "failed"; step: RestartStep; because: RestartFailure };

/** What a look at the window gives. */
type Seen =
  | { kind: "picture"; picture: StillPicture }
  /** A window without a Frame: an all-black one. */
  | { kind: "black" }
  | { kind: "gone" };

const codeOf = (error: unknown) =>
  error instanceof GameError ? error.code : null;

/** Whether there is no Game window; it sends no input. */
export const isGameGone = async (
  control: Pick<GameControl, "stillPicture">
): Promise<boolean> => {
  try {
    await control.stillPicture();
    return false;
  } catch (error) {
    return codeOf(error) === "no-game-window";
  }
};

export type RestartStepsDeps = {
  /** The restart's own Run; every look and click goes through its Game. */
  run: GameRun;
  control: GameControl;
  progress: RestartProgress;
  /** After the last look and before the close: ends the Runs on the game. */
  beforeClose: () => Promise<void>;
  onStep: (step: RestartStep) => void;
};

/** One try. Rejects only when its Run is cancelled; a close is finished first. */
export const takeRestartSteps = async ({
  run,
  control,
  progress,
  beforeClose,
  onStep,
}: RestartStepsDeps): Promise<RestartEnd> => {
  const { game, token } = run;
  const { proven, character } = progress;
  let step: RestartStep = "closing";
  let entered: RestartStep | null = null;
  const enter = (next: RestartStep): void => {
    step = next;
    if (entered !== next) {
      entered = next;
      onStep(next);
    }
  };
  const failed = (because: RestartFailure): RestartEnd => ({
    kind: "failed",
    step,
    because,
  });

  const see = async (): Promise<Seen> => {
    try {
      const picture = await control.stillPicture();
      token.throwIfCancelled();
      return { kind: "picture", picture };
    } catch (error) {
      token.throwIfCancelled();
      return codeOf(error) === "no-game-window"
        ? { kind: "gone" }
        : { kind: "black" };
    }
  };

  const isOwn = (process: GameProcess): boolean => {
    if (progress.isStartOpen && !isSameStart(process, proven.process)) {
      progress.isStartOpen = false;
      progress.own = process;
    }
    return progress.own !== null && isSameStart(process, progress.own);
  };

  /** Null when the game is closed. */
  const close = async (): Promise<RestartEnd | null> => {
    enter("closing");
    if (progress.closes >= MAX_CLOSES) {
      return failed("closes-used");
    }
    await beforeClose();
    token.throwIfCancelled();
    progress.isClosing = true;
    try {
      const closed = await control.closeGame(run, proven);
      progress.closes++;
      progress.mayStart = true;
      logger.log(
        `game restart: the game is closed, ${closed.forceMs === null ? "it went when asked" : "it had to be forced"}`
      );
    } catch (error) {
      if (isCancellation(error)) {
        throw error;
      }
      logger.warn(`game restart: the close failed - ${errorMessage(error)}`);
      switch (codeOf(error)) {
        case "no-game-window":
        case "other-process":
          return { kind: "left-to-player" };
        case "other-frame": {
          const look = await lookInPlay({ game, control });
          return look.inPlay ? arrive(look.picture) : failed("other-frame");
        }
        case "steam-missing":
          return failed("steam-missing");
        case "no-rights":
          return failed("no-rights");
        case "bad-request":
          return failed("unknown");
      }
      // The close had begun, or may have: whatever is left of it is the app's.
      progress.closes++;
      progress.mayStart = true;
      return failed(codeOf(error) === "not-closed" ? "not-closed" : "unknown");
    } finally {
      progress.isClosing = false;
    }
    token.throwIfCancelled();
    return null;
  };

  const windowComes = async (): Promise<boolean> => {
    const end = Date.now() + WINDOW_WITHIN_MS;
    while ((await see()).kind === "gone") {
      if (Date.now() >= end) {
        return false;
      }
      await delay(LOOK_MS, token);
    }
    return true;
  };

  /** Null when a window is there. */
  const start = async (): Promise<RestartEnd | null> => {
    enter("starting");
    const wasOpen = progress.isStartOpen;
    progress.isStartOpen = true;
    try {
      const { process } = await control.startGame(run);
      progress.own = process;
      progress.isStartOpen = false;
      return null;
    } catch (error) {
      if (isCancellation(error)) {
        throw error;
      }
      logger.warn(`game restart: the start failed - ${errorMessage(error)}`);
      switch (codeOf(error)) {
        case "steam-missing":
          progress.isStartOpen = wasOpen;
          return failed("steam-missing");
        case "already-running":
          progress.isStartOpen = wasOpen;
          return (await windowComes()) ? null : failed("already-running");
        // Steam may still bring it, once somebody has answered it.
        case "no-process":
          return failed("no-process");
        case "no-window":
          return failed("no-window");
      }
      return failed("unknown");
    }
  };

  const resize = async (): Promise<void> => {
    try {
      await control.resizeWindow();
    } catch (error) {
      logger.warn(`game restart: the resize failed - ${errorMessage(error)}`);
    }
  };

  /** A character is in play: which one? */
  const arrive = async ({ process }: StillPicture): Promise<RestartEnd> => {
    enter("in-play");
    const back = {
      process,
      isRestarted: !isSameStart(process, proven.process),
    };
    if (character.name !== null) {
      const seen = await compareInBar(control, character.name, token);
      token.throwIfCancelled();
      return seen === "same"
        ? { kind: "back", back: { ...back, character: "same" } }
        : { kind: "other-character" };
    }
    if (!isOwn(process)) {
      return { kind: "back", back: { ...back, character: "unknown" } };
    }
    return (await isInPlayAtPlace({ game, token, place: character.place }))
      ? { kind: "back", back: { ...back, character: "same" } }
      : { kind: "other-character" };
  };

  /** From a window that is there to the character in play. */
  const bringIntoPlay = async (): Promise<RestartEnd> => {
    const isNew = step === "starting" && progress.own !== null;
    if (progress.mayStart && step !== "starting") {
      enter("starting");
    }
    let hasPlayed = false;
    let end = Date.now() + MAIN_MENU_WITHIN_MS;
    let resizeAt = Date.now();
    // A window the app just made is resized whatever it shows.
    if (isNew) {
      await resize();
      resizeAt += RESIZE_EVERY_MS;
    }
    for (;;) {
      const seen = await see();
      if (seen.kind === "picture") {
        const isOurs = isOwn(seen.picture.process);
        const look = await lookInPlay({ game, control });
        token.throwIfCancelled();
        if (look.inPlay) {
          return arrive(look.picture);
        }
        if (!isOurs) {
          return { kind: "left-to-player" };
        }
        if (look.because === "main-menu" && !hasPlayed) {
          enter("picking");
          const pick = await pickCharacter({ game, control, token, character });
          switch (pick.kind) {
            case "not-found":
              return { kind: "name-not-found" };
            case "failed":
              return failed(pick.step === "pick" ? "no-pick" : "play-dead");
            case "entering":
              hasPlayed = true;
              end = Date.now() + IN_PLAY_WITHIN_MS;
              enter("in-play");
          }
        }
      } else if (
        seen.kind === "black" &&
        (progress.own !== null || progress.isStartOpen) &&
        Date.now() >= resizeAt
      ) {
        await resize();
        resizeAt = Date.now() + RESIZE_EVERY_MS;
      }
      if (Date.now() >= end) {
        return failed(hasPlayed ? "not-in-play" : "no-main-menu");
      }
      await delay(LOOK_MS, token);
    }
  };

  try {
    const seen = await see();
    let isGone = seen.kind === "gone";
    if (
      seen.kind === "black" &&
      progress.own === null &&
      !progress.isStartOpen
    ) {
      return progress.mayStart
        ? { kind: "left-to-player" }
        : failed("no-picture");
    }
    if (
      seen.kind === "picture" &&
      seen.picture.frame === proven.frame &&
      isSameStart(seen.picture.process, proven.process)
    ) {
      const end = await close();
      if (end !== null) {
        return end;
      }
      isGone = true;
    }
    if (isGone) {
      if (!progress.mayStart) {
        return { kind: "left-to-player" };
      }
      const end = await start();
      if (end !== null) {
        return end;
      }
    }
    return await bringIntoPlay();
  } catch (error) {
    token.throwIfCancelled();
    if (isCancellation(error)) {
      throw error;
    }
    logger.error(`game restart: ${step} broke off - ${errorMessage(error)}`);
    return failed("unknown");
  }
};
