// The steps of a Game restart (CONTEXT.md, #460, #461): close the Frozen game
// of the proof, start it through Steam, pick the character, see it in play. A
// try goes on from wherever the game stands, so the same call takes up a
// restart that was stopped or failed before. When there may be a try is not
// decided here: see `game-restart.ts`.
//
// A game the player started is never closed, clicked or resized.

import { join } from "node:path";
import { errorMessage } from "../../shared/error-message";
import type { RestartFailure, RestartStep } from "../../shared/freeze";
import type {
  GameControl,
  GameProcess,
  StillPicture,
} from "../game/game-control";
import type { GameRun } from "../game/game-run";
import { GameError, isCancellation } from "../game/protocol";
import { MAIN_MENU_PLAY } from "../scripts/game-nav/main-menu";
import { delay } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import { clearTheWay, putAutoBack } from "./arrival";
import { type FalseProofs, isSameStart } from "./false-proof";
import { lookInPlay } from "./in-play";
import { compareInBar, type KeptCharacter } from "./kept-character";
import { pickCharacter } from "./pick-character";
import { isInPlayAtPlace } from "./place-in-play";
import type { BackInPlay } from "./queue-block";
import { MOVES_WITHIN_MS } from "./timing";

const SECOND_MS = 1000;
/** The close and the start have their limits in the backend; these are the
 *  others, all proposals of #460. */
const WINDOW_WITHIN_MS = 30 * SECOND_MS;
const MAIN_MENU_WITHIN_MS = 180 * SECOND_MS;
const IN_PLAY_WITHIN_MS = 60 * SECOND_MS;
/** A new window stays black until it is resized once (#458). */
const RESIZE_EVERY_MS = 10 * SECOND_MS;
const LOOK_MS = SECOND_MS;
/** In one Game restart, the Frozen game included. The others are for a game
 *  the app itself started that never came in play. */
export const MAX_CLOSES = 3;

/** One Game restart from its proof to its end, over all its tries. */
export type RestartProgress = {
  /** The last look of the proof: the first game that may be closed, as long as
   *  it shows that Frame. */
  readonly proven: StillPicture;
  readonly character: KeptCharacter & {
    readonly place: NonNullable<KeptCharacter["place"]>;
  };
  closes: number;
  /** The app closed the game, so the app may start it. */
  mayStart: boolean;
  /** Steam was asked and no game came yet: one that comes is the app's. */
  isStartOpen: boolean;
  /** When Steam was asked last; null before the first time. */
  askedAt: number | null;
  /** The start of the game the app made; null when there is none. */
  own: GameProcess | null;
  /** A character was in play in it, or may have been: it is never closed. */
  wasOwnInPlay: boolean;
  /** The game that the backend is closing right now. */
  closing: GameProcess | null;
};

export const newRestartProgress = (
  proof: Pick<RestartProgress, "proven" | "character">
): RestartProgress => ({
  ...proof,
  closes: 0,
  mayStart: false,
  isStartOpen: false,
  askedAt: null,
  own: null,
  wasOwnInPlay: false,
  closing: null,
});

export type RestartEnd =
  | { kind: "back"; back: BackInPlay }
  /** Another character is in play, or it is not sure who is. */
  | { kind: "other-character" }
  | { kind: "name-not-found" }
  /** There is no game that the app may close, start or click. */
  | { kind: "left-to-player" }
  /** Only one more close could help, and there may be none. */
  | { kind: "closes-used" }
  | { kind: "failed"; step: RestartStep; because: RestartFailure };

/** What a look at the window gives. */
type Seen =
  | { kind: "picture"; picture: StillPicture }
  /** A window without a Frame: an all-black one. */
  | { kind: "black" }
  | { kind: "gone" };

const inSeconds = (ms: number): string => `${(ms / SECOND_MS).toFixed(1)} s`;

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
  falseProofs: Pick<FalseProofs, "moves">;
  /** After the last look and before the close: ends the Runs on the game. */
  beforeClose: () => Promise<void>;
  /** Whether a Script that starts over will set AUTO itself (#461). */
  leavesAuto: () => boolean;
  /** Where the Run's Kept Frames go. They show names: their path and what is
   *  on them is not for the log. */
  keptFrameDir: (runId: string) => string;
  onStep: (step: RestartStep) => void;
};

/** One try. Rejects only when its Run is cancelled; a close is finished first. */
export const takeRestartSteps = async ({
  run,
  control,
  progress,
  falseProofs,
  beforeClose,
  leavesAuto,
  keptFrameDir,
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

  let kept = 0;
  /** Keeps a Frame of what is there now; without one the restart goes on. */
  const keepFrame = async (what: string): Promise<void> => {
    try {
      const file = `${String(kept).padStart(2, "0")}-${what}.png`;
      await game.look(MAIN_MENU_PLAY, {
        saveFrameTo: join(keptFrameDir(run.runId), file),
      });
      kept++;
    } catch {
      token.throwIfCancelled();
      // As with a black window or a Closed game. Why is left out: it can hold
      // the path.
      logger.log(`game restart: no Frame could be kept (${what})`);
    }
  };

  const takeAsOwn = (process: GameProcess): void => {
    progress.isStartOpen = false;
    progress.own = process;
    progress.wasOwnInPlay = false;
  };

  const isOwn = (process: GameProcess): boolean => {
    if (progress.isStartOpen && !isSameStart(process, proven.process)) {
      takeAsOwn(process);
    }
    return progress.own !== null && isSameStart(process, progress.own);
  };

  /**
   * Closes the game while it still shows that picture; null when it is closed.
   * `orElse`: how the try ends when the game is not as the picture says.
   */
  const close = async (
    picture: StillPicture,
    orElse?: RestartEnd
  ): Promise<RestartEnd | null> => {
    enter("closing");
    await keepFrame(picture === proven ? "frozen" : "not-in-play");
    await beforeClose();
    token.throwIfCancelled();
    progress.closing = picture.process;
    try {
      const closed = await control.closeGame(run, picture);
      progress.closes++;
      progress.mayStart = true;
      logger.log(
        `game restart: the game is closed, ${
          closed.forceMs === null
            ? `it went ${inSeconds(closed.askMs)} after it was asked`
            : `it had to be forced: asked for ${inSeconds(closed.askMs)}, gone ${inSeconds(closed.forceMs)} after that, ${closed.forcedChildren} child processes ended one by one`
        }; Steam's Running is ${closed.steamStillCounts ? "still 1" : "0"} after ${inSeconds(closed.steamMs)}`
      );
    } catch (error) {
      if (isCancellation(error)) {
        throw error;
      }
      logger.warn(`game restart: the close failed - ${errorMessage(error)}`);
      switch (codeOf(error)) {
        case "no-game-window":
        case "other-process":
          return orElse ?? { kind: "left-to-player" };
        case "other-frame": {
          if (orElse !== undefined) {
            return orElse;
          }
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
      progress.closing = null;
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
    progress.askedAt = Date.now();
    try {
      const started = await control.startGame(run);
      takeAsOwn(started.process);
      logger.log(
        `game restart: the game is started: its process came after ${inSeconds(started.processMs)}, its window after ${inSeconds(started.windowMs)}; Steam ${started.steamWasRunning ? "was running" : "was not running"}${started.steamUpdated ? " and updated the game" : ""}; the Windows session was ${started.sessionConnected ? "connected" : "disconnected"}`
      );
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

  const resize = async (): Promise<boolean> => {
    try {
      await control.resizeWindow();
      return true;
    } catch (error) {
      logger.warn(`game restart: the resize failed - ${errorMessage(error)}`);
      return false;
    }
  };

  /** A character is in play: which one? */
  const arrive = async ({ process }: StillPicture): Promise<RestartEnd> => {
    enter("in-play");
    falseProofs.moves(proven, process);
    // What covers the game now is on this Frame, a time-away panel for one.
    await keepFrame("in-play");
    const isOurs = isOwn(process);
    if (isOurs) {
      progress.wasOwnInPlay = true;
      await clearTheWay({ game, token });
    }
    const who = await seeWhoIsBack(process, isOurs);
    if (who.kind === "back" && isOurs) {
      await putAutoBack({ game, token, before: character.auto, leavesAuto });
      await keepFrame("done");
    }
    return who;
  };

  const seeWhoIsBack = async (
    process: GameProcess,
    isOurs: boolean
  ): Promise<RestartEnd> => {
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
    if (!isOurs) {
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
    /** For the log: only a window that came in this try is measured. */
    const windowAt = isNew ? Date.now() : null;
    let resizes = 0;
    let pictureAt: number | null = null;
    let playAt = 0;
    // A window the app just made is resized whatever it shows.
    if (isNew) {
      resizes += Number(await resize());
      resizeAt += RESIZE_EVERY_MS;
    }
    for (;;) {
      const seen = await see();
      const seenAt = Date.now();
      if (seen.kind === "picture") {
        if (pictureAt === null) {
          pictureAt = seenAt;
          if (windowAt !== null) {
            logger.log(
              `game restart: the first picture came ${inSeconds(seenAt - windowAt)} after the window, with ${resizes} resizes`
            );
            await keepFrame("first-picture");
          }
        }
        const isOurs = isOwn(seen.picture.process);
        const look = await lookInPlay({ game, control });
        token.throwIfCancelled();
        if (look.inPlay) {
          if (hasPlayed) {
            logger.log(
              `game restart: in play ${inSeconds(seenAt - playAt)} after Play`
            );
          }
          return arrive(look.picture);
        }
        if (!isOurs) {
          // The Frozen game with another picture than that of the proof, which
          // nothing but a new proof could close; or it did not go.
          return look.because === "still" &&
            isSameStart(look.picture.process, proven.process)
            ? failed(progress.closes > 0 ? "not-closed" : "other-frame")
            : { kind: "left-to-player" };
        }
        if (look.because === "still") {
          progress.wasOwnInPlay = true;
        }
        if (look.because === "main-menu" && !hasPlayed) {
          enter("picking");
          logger.log(
            `game restart: the Play button is there, ${windowAt === null ? "not measured how long it took: the window was there before this try" : `${inSeconds(seenAt - pictureAt)} after the first picture`}`
          );
          await keepFrame("main-menu");
          const pick = await pickCharacter({
            game,
            control,
            token,
            character,
            onPlay: () => {
              playAt = Date.now();
            },
          });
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
        resizes += Number(await resize());
        resizeAt = Date.now() + RESIZE_EVERY_MS;
      }
      if (Date.now() >= end) {
        if (windowAt !== null && pictureAt === null) {
          logger.warn(
            `game restart: no picture ${inSeconds(Date.now() - windowAt)} after the window, with ${resizes} resizes`
          );
        }
        return failed(hasPlayed ? "not-in-play" : "no-main-menu");
      }
      await delay(LOOK_MS, token);
    }
  };

  /**
   * Closes the game the app started, which came no further within its time
   * again. The look that shows no character in play is the one it is closed on:
   * a game whose picture moves or is black is left as it is, because the app
   * could not be sure of it.
   */
  const closeOwn = async (failure: RestartEnd): Promise<RestartEnd | null> => {
    if (progress.wasOwnInPlay) {
      return failure;
    }
    if (progress.closes >= MAX_CLOSES) {
      return { kind: "closes-used" };
    }
    const look = await lookInPlay({ game, control });
    token.throwIfCancelled();
    if (look.inPlay) {
      return arrive(look.picture);
    }
    if (
      look.because === "no-look" ||
      look.because === "still" ||
      !isOwn(look.picture.process)
    ) {
      logger.log("game restart: the started game cannot be closed safely");
      return failure;
    }
    await delay(MOVES_WITHIN_MS, token);
    return close(look.picture, failure);
  };

  const goOn = async (): Promise<RestartEnd> => {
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
      if (progress.closes > 0) {
        return failed("not-closed");
      }
      const end = await close(proven);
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
    const end = await bringIntoPlay();
    if (isGone || end.kind !== "failed" || progress.own === null) {
      return end;
    }
    return (await closeOwn(end)) ?? (await start()) ?? (await bringIntoPlay());
  };

  try {
    const end = await goOn();
    if (end.kind !== "back") {
      await keepFrame(end.kind);
    }
    return end;
  } catch (error) {
    token.throwIfCancelled();
    if (isCancellation(error)) {
      throw error;
    }
    logger.error(`game restart: ${step} broke off - ${errorMessage(error)}`);
    return failed("unknown");
  }
};
