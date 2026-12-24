// Leads the Game restart of a proven Frozen game (#456, #460, #480): whether
// it may begin or go on, when it is tried again, what stops it, and what the
// player reads afterwards.
// The steps themselves are in `restart-steps.ts`; the Queue stays blocked
// from the proof to the end.
//
// Everything is kept in memory: after a start of the app a Closed game stays
// closed.

import { errorMessage } from "../../shared/error-message";
import type {
  BlockReason,
  NewFreezeNotice,
  RestartingGame,
  RestartStep,
} from "../../shared/freeze";
import type { GameControl, GameProcess } from "../game/game-control";
import type { GameRun } from "../game/game-run";
import { isCancellation } from "../game/protocol";
import type { QueueEngine } from "../queue/engine";
import { createCancellationToken, delay } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import type { FrozenGame } from "./blocked-look";
import { type FalseProofs, isSameStart } from "./false-proof";
import type { FreezeProof } from "./freeze-check";
import type { BackInPlay, QueueBlock } from "./queue-block";
import {
  isGameGone,
  MAX_CLOSES,
  newRestartProgress,
  type RestartEnd,
  type RestartProgress,
  takeRestartSteps,
} from "./restart-steps";
import { seconds } from "./timing";

const RESTART_RUN = { id: "game-restart", name: "Game restart" };

const MINUTE_MS = 60_000;
/** After a failed step: the first planned try, then one after each wait (#460). */
const FIRST_TRY_AFTER_MS = 5 * MINUTE_MS;
const TRY_EVERY_MS = 60 * MINUTE_MS;
const MAX_TRIES = 12;
/** A freeze this soon after the last Game restart is one more in a row (#457). */
const AGAIN_WITHIN_MS = 30 * MINUTE_MS;
/** From this many in a row on, each restart waits first. */
const WAITS_FROM_FREEZE = 3;
const WAIT_WHEN_AGAIN_MS = 60 * MINUTE_MS;

/** A window came 1.3 s after Steam was asked (#458); this long one may be on its way. */
const WINDOW_COMES_MS = 5000;
const LOOK_MS = 250;

/** The blocks of a restart that goes on by itself, or on "try now" only. */
const WAITS_FOR_TRY: ReadonlySet<BlockReason["kind"]> = new Set([
  "frozen-again",
  "step-failed",
  "tries-used",
  "closes-used",
]);

/** The blocks that a try may end. In the others the player has the word. */
const MAY_GO_ON: ReadonlySet<BlockReason["kind"]> = new Set([
  ...WAITS_FOR_TRY,
  "frozen",
  "stopped",
]);

/** Who ended a try. `run`: only its Run was cancelled (`/cancel`). */
type StoppedBy = "switch" | "pause" | "emptied" | "run";

/** What a stopped try leaves behind. */
type Left = "frozen" | "closed" | "started";

/** How a try ended. */
type TryEnd = RestartEnd | { kind: "stopped"; game: Left };

export type GameRestartDeps = {
  control: GameControl;
  engine: () => Pick<QueueEngine, "cutOff" | "runOwn" | "get">;
  block: QueueBlock;
  falseProofs: FalseProofs;
  publish: (restarting: RestartingGame) => void;
  publishSwitch: (isOn: boolean) => void;
  addNotice: (notice: NewFreezeNotice) => void;
  /** Whether a Script that starts over will set AUTO itself (#461). */
  leavesAuto: () => boolean;
  /** Where a Run's Kept Frames go; they show names and stay on this PC. */
  keptFrameDir: (runId: string) => string;
};

export type GameRestart = ReturnType<typeof createGameRestart>;

const isOwn = ({ own }: RestartProgress, process: GameProcess): boolean =>
  own !== null && isSameStart(own, process);

export const createGameRestart = (deps: GameRestartDeps) => {
  const { control, engine, block } = deps;
  let isOn = false;
  /** The restart that a proof allows, with how far it got; null without one. */
  let restart: {
    readonly since: number;
    readonly lostMs: number;
    readonly resizeFailed: boolean;
    readonly progress: RestartProgress;
    /** When its first try began. */
    beganAt: number | null;
    /** The planned tries begun after a failed step. */
    tries: number;
    /** A look of the block already led to a try of its own; see `arrives`. */
    hasArrived: boolean;
  } | null = null;
  /** The next planned try. */
  let planned: ReturnType<typeof setTimeout> | null = null;
  /** The freezes in a row, each soon after a restart. It outlives them. */
  let freezes = 0;
  /** When the last game the app had closed was in play again. */
  let lastRestartAt: number | null = null;
  /** The try under way. */
  let going: {
    readonly progress: RestartProgress;
    cancel: () => void;
    stoppedBy: StoppedBy | null;
    left: Left | null;
    /** Asked to go on again while it was still ending. */
    isWantedAgain: boolean;
  } | null = null;

  /** Whether the switch and the Queue let a restart begin or go on. */
  const isAllowed = (): boolean =>
    isOn && restart !== null && engine().get().engineState !== "paused";

  const stop = (by: StoppedBy): void => {
    if (going !== null) {
      going.stoppedBy = going.stoppedBy === "emptied" ? "emptied" : by;
      going.isWantedAgain = false;
      going.cancel();
    }
  };

  const isAgain = (): boolean => freezes >= WAITS_FROM_FREEZE;

  const dropPlan = (): void => {
    if (planned !== null) {
      clearTimeout(planned);
      planned = null;
      block.dropNextTry();
    }
  };

  /** Goes on by itself after that long; when that is. */
  const plan = (waitMs: number, begin: () => void): number => {
    dropPlan();
    planned = setTimeout(() => {
      planned = null;
      begin();
    }, waitMs);
    return Date.now() + waitMs;
  };

  const tellRestarted = ({
    since,
    lostMs,
    beganAt,
  }: NonNullable<typeof restart>): void =>
    deps.addNotice({
      kind: "restarted",
      at: beganAt ?? since,
      tookMs: Date.now() - (beganAt ?? since),
      lostMs,
    });

  /**
   * The game is in play and the block over: nothing is left to restart. `back`:
   * the block ended by itself on that game, so nobody told the player yet.
   */
  const isOver = (back: BackInPlay | null = null): void => {
    if (
      restart !== null &&
      back !== null &&
      isOwn(restart.progress, back.process)
    ) {
      tellRestarted(restart);
    }
    if (restart?.progress.mayStart) {
      lastRestartAt = Date.now();
    }
    restart = null;
    dropPlan();
  };

  const tellStaysClosed = (): void => {
    logger.warn("game restart: the game stays closed");
    deps.addNotice({ kind: "stays-closed", at: Date.now() });
  };

  /** One try as its own Run does it, with its log lines. */
  const take = async (
    run: GameRun,
    {
      progress,
      since,
      lostMs,
      resizeFailed,
      beganAt,
    }: NonNullable<typeof restart>,
    onStep: (step: RestartStep) => void
  ): Promise<RestartEnd> => {
    logger.log(
      `game restart: the game is frozen since ${new Date(since).toISOString()}; the last Heartbeat was ${seconds(lostMs)} s old then`
    );
    logger.log(
      `game restart: the resize of the Freeze check woke the game: ${resizeFailed ? "not known, it failed" : "no"}`
    );
    const end = await takeRestartSteps({
      run,
      control,
      progress,
      falseProofs: deps.falseProofs,
      leavesAuto: deps.leavesAuto,
      keptFrameDir: deps.keptFrameDir,
      beforeClose: () => engine().cutOff({ frozeAt: since, adhoc: true }),
      onStep: (step) => {
        logger.log(`game restart: ${step}`);
        onStep(step);
      },
    });
    if (end.kind === "back") {
      logger.log(
        `game restart: back in play after ${seconds(Date.now() - (beganAt ?? since))} s, with ${end.back.character === "same" ? "the same character" : "a character that was not compared"}; about ${seconds(lostMs)} s of play lost`
      );
    } else if (end.kind === "failed") {
      logger.warn(
        `game restart: failed at ${end.step}, ${end.because}; the Queue stays blocked`
      );
    } else {
      logger.warn(`game restart: ended, ${end.kind}; the Queue stays blocked`);
    }
    return end;
  };

  const leftBehind = async (progress: RestartProgress): Promise<Left> => {
    if (!progress.mayStart) {
      return "frozen";
    }
    const comesBy =
      progress.isStartOpen && progress.askedAt !== null
        ? progress.askedAt + WINDOW_COMES_MS
        : 0;
    while (await isGameGone(control)) {
      if (Date.now() >= comesBy) {
        return "closed";
      }
      await delay(LOOK_MS, createCancellationToken());
    }
    return "started";
  };

  const stoppedReason = (
    game: Left,
    since: number,
    canRestart: boolean
  ): BlockReason =>
    game === "frozen"
      ? { kind: "frozen", since, canRestart }
      : { kind: "stopped", game, canRestart };

  const conclude = (
    end: TryEnd,
    mine: NonNullable<typeof restart>,
    takesAnyone: boolean
  ): void => {
    const { progress, since, tries } = mine;
    const canRestart = restart !== null;
    const frozen = block.frozen();
    const frozeWith = frozen?.character?.calledInSave ?? null;
    // With no name to compare, only the Players screen says who is in play.
    const known: FrozenGame | null =
      frozen !== null &&
      frozen.character !== null &&
      progress.character.name === null &&
      progress.own !== null
        ? { ...frozen, unsureIn: progress.own }
        : frozen;
    switch (end.kind) {
      case "back":
        if (progress.mayStart) {
          tellRestarted(mine);
        }
        isOver();
        block.end(end.back);
        break;
      case "other-character":
        block.block({ kind: "other-character", frozeWith }, known, null, {
          kind: "left-to-player",
          frozeWith,
        });
        if (takesAnyone) {
          block.goOnWithAnyone();
        }
        break;
      case "name-not-found":
      case "left-to-player":
        block.block({ kind: end.kind, frozeWith }, known);
        break;
      case "closes-used":
        block.block({ kind: "closes-used", closes: MAX_CLOSES }, known);
        break;
      case "failed": {
        const { step, because } = end;
        if (tries >= MAX_TRIES) {
          block.block({ kind: "tries-used", tries, step, because }, known);
          break;
        }
        block.block(
          { kind: "step-failed", step, because },
          known,
          isAllowed()
            ? plan(tries === 0 ? FIRST_TRY_AFTER_MS : TRY_EVERY_MS, () => {
                mine.tries++;
                logger.log(
                  `game restart: try ${mine.tries} of ${MAX_TRIES} after a failed step`
                );
                goOn();
              })
            : null
        );
        break;
      }
      case "stopped":
        block.block(stoppedReason(end.game, since, canRestart), known);
    }
  };

  /** The switch went off between two tries: what is left is shown instead. */
  const standDown = async (): Promise<void> => {
    dropPlan();
    const mine = restart;
    const reason = block.reason();
    // A try under way shows itself what it leaves.
    if (
      going !== null ||
      mine === null ||
      reason === null ||
      !WAITS_FOR_TRY.has(reason.kind)
    ) {
      return;
    }
    const game = await leftBehind(mine.progress);
    // The switch may be on again, or a look may have seen something else.
    if (isOn || restart !== mine || block.reason() !== reason) {
      return;
    }
    if (game === "closed") {
      tellStaysClosed();
    }
    block.block(stoppedReason(game, mine.since, true), block.frozen());
  };

  /**
   * One try from wherever the game stands. `takesAnyone`: the player resumed
   * the Queue, which says to go on with whoever is in play (#461).
   */
  const go = async (takesAnyone: boolean): Promise<void> => {
    const mine = restart;
    if (mine === null) {
      return;
    }
    const startedAt = Date.now();
    mine.beganAt ??= startedAt;
    const attempt: NonNullable<typeof going> = {
      progress: mine.progress,
      cancel: () => {},
      stoppedBy: null,
      left: null,
      isWantedAgain: false,
    };
    going = attempt;
    dropPlan();
    block.hold();
    const show = (step: RestartStep): void =>
      deps.publish({ kind: "restarting", step, startedAt });
    show(mine.progress.mayStart ? "starting" : "closing");
    let end: TryEnd;
    try {
      const { cancel, ended } = engine().runOwn(RESTART_RUN, async (run) => {
        try {
          return await take(run, mine, show);
        } catch (error) {
          if (isCancellation(error)) {
            const game = await leftBehind(mine.progress);
            logger.warn(
              `game restart: stopped by ${attempt.stoppedBy ?? "run"}; the game is ${game === "started" ? "starting or on its main menu" : game}`
            );
            attempt.left = game;
          }
          throw error;
        }
      });
      attempt.cancel = cancel;
      end = await ended;
    } catch (error) {
      if (!isCancellation(error)) {
        logger.error(`game restart: broke off - ${errorMessage(error)}`);
      }
      end =
        attempt.left === null
          ? { kind: "failed", step: "closing", because: "unknown" }
          : { kind: "stopped", game: attempt.left };
    }
    going = null;
    if (end.kind === "stopped") {
      if (attempt.isWantedAgain && isAllowed()) {
        void go(takesAnyone);
        return;
      }
      if (end.game === "closed" && attempt.stoppedBy !== "pause") {
        tellStaysClosed();
      }
    }
    conclude(end, mine, takesAnyone);
    if (!isOn) {
      // It was turned off just as the try ended by itself.
      void standDown();
    }
  };

  /**
   * Begins the restart of a proof, or goes on with it from wherever the game
   * stands. False when there is none to go on with, or it is not allowed.
   */
  const goOn = (takesAnyone = false): boolean => {
    if (!isAllowed()) {
      return false;
    }
    if (going !== null) {
      going.isWantedAgain = going.stoppedBy !== null;
      return true;
    }
    const reason = block.reason();
    if (reason === null || !MAY_GO_ON.has(reason.kind)) {
      return false;
    }
    void go(takesAnyone);
    return true;
  };

  return {
    /**
     * A proof, with the block already on it. Allows a restart when it is known
     * who was in play; it begins with `goOn`.
     */
    proven: ({ picture, since, save, resizeFailed }: FreezeProof): void => {
      dropPlan();
      freezes =
        lastRestartAt !== null && since - lastRestartAt <= AGAIN_WITHIN_MS
          ? freezes + 1
          : 1;
      if (freezes > 1) {
        logger.warn(
          `game restart: the game froze again soon after the last restart, ${freezes} times in a row`
        );
      }
      const character = block.frozen()?.character ?? null;
      const place = character?.place ?? null;
      if (character === null || place === null) {
        restart = null;
        block.block(
          { kind: "frozen", since, canRestart: false },
          block.frozen()
        );
        return;
      }
      restart = {
        since,
        lostMs: Math.max(0, since - save.heartbeat),
        resizeFailed,
        progress: newRestartProgress({
          proven: picture,
          character: { ...character, place },
        }),
        beganAt: null,
        tries: 0,
        hasArrived: false,
      };
    },

    /** Whether a restart may begin or go on now. */
    isAllowed,

    /** Whether the game keeps freezing: the item of the Run that is cut off
     *  goes behind the others, and the restart waits. */
    isAgain,

    /** Begins the restart of a proof just made; later when the game keeps
     *  freezing. */
    begin: (): void => {
      const reason = block.reason();
      if (!isAgain() || !isAllowed() || reason?.kind !== "frozen") {
        goOn();
        return;
      }
      block.block(
        { kind: "frozen-again", since: reason.since, times: freezes },
        block.frozen(),
        plan(WAIT_WHEN_AGAIN_MS, () => goOn())
      );
    },

    /**
     * The last look before a Run is cut off for the restart: whether the game
     * is not the frozen one of the proof any more, but still the same start of
     * it or none. Then the Run goes on and meets what is there.
     */
    hasChanged: async (): Promise<boolean> => {
      const proven = restart?.progress.proven;
      if (proven === undefined) {
        return false;
      }
      try {
        const seen = await control.stillPicture();
        if (
          !isSameStart(seen.process, proven.process) ||
          seen.frame === proven.frame
        ) {
          return false;
        }
        await deps.falseProofs.changed(proven, seen).catch(() => {});
        return true;
      } catch {
        return isGameGone(control);
      }
    },

    goOn,

    /**
     * A look of the block sees the right character in play. In a game the app
     * started, the restart then ends as it always does, by a try that finds it
     * there: a message is closed, AUTO set, the player told. False when it is
     * not for the app to do; then the block ends as it is. Only once in a
     * restart, so that a try that fails here cannot go round in circles.
     */
    arrives: (process: GameProcess, takesAnyone: boolean): boolean => {
      const mine = restart;
      if (
        mine === null ||
        going !== null ||
        mine.hasArrived ||
        !isAllowed() ||
        !isOwn(mine.progress, process)
      ) {
        return false;
      }
      mine.hasArrived = true;
      mine.progress.wasOwnInPlay = true;
      logger.log("game restart: the character came in play after all");
      void go(takesAnyone);
      return true;
    },

    /**
     * The player does not wait for the next try (#480). It lifts no limit and
     * uses up no planned try; the next one counts from its end.
     */
    tryNow: (): void => {
      logger.log("game restart: the player says to try now");
      goOn();
    },

    /** The player turned "restart a frozen game" on or off. */
    setSwitch: (on: boolean): void => {
      if (on === isOn) {
        return;
      }
      isOn = on;
      logger.log(`game restart: the switch is ${on ? "on" : "off"}`);
      deps.publishSwitch(on);
      if (on) {
        goOn();
      } else {
        stop("switch");
        void standDown();
      }
    },

    /** The player paused the Queue; its resume is `goOn`. */
    pause: (): void => {
      stop("pause");
      dropPlan();
    },

    /**
     * The player emptied the Queue: a restart ends for good, and the app does
     * not start the game any more (#460).
     */
    drop: (): void => {
      const dropped = restart;
      restart = null;
      dropPlan();
      if (going !== null) {
        stop("emptied");
      } else if (dropped?.progress.mayStart) {
        void isGameGone(control).then((isGone) => {
          if (isGone) {
            tellStaysClosed();
          }
        });
      }
    },

    /** The block is over: there is nothing left to restart. */
    forget: isOver,

    /** The game that is being closed right now; null when none is. */
    closingGame: (): GameProcess | null => going?.progress.closing ?? null,
  } as const;
};
