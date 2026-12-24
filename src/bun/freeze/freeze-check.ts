// The Freeze check (CONTEXT.md, #459): a picture that stands still for 10 s
// during the Run of a Queue item holds that Run in front of the Game seam,
// until the picture moves again, a newer Heartbeat shows that the game runs,
// or both have stood still long enough to prove a Frozen game. It sends no
// input. What a proof leads to is not decided here: see `onProof`.

import { AsyncLocalStorage } from "node:async_hooks";
import { errorMessage } from "../../shared/error-message";
import type { CheckingGame, NoProofCause } from "../../shared/freeze";
import type { Game } from "../game/game";
import type { GameControl, StillPicture } from "../game/game-control";
import type { GameRun } from "../game/game-run";
import {
  type LocalSave,
  type LocalSaveReading,
  longestWriteGapMs,
} from "../local-save/local-save";
import type { LocalSaveThread } from "../local-save/local-save-thread";
import {
  type CancellationToken,
  delay,
  OperationCancelledError,
} from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import { showsMainMenu } from "./in-play";
import { MOVES_WITHIN_MS, seconds } from "./timing";

/** A picture that stands still this long raises the suspicion; the backend's event counts it too. */
const SUSPICION_MS = 10_000;
/** Looks are close together at first, because most stalls are short. */
const FAST_LOOKS_FOR_MS = 10_000;
const FAST_LOOK_MS = 1000;
const LOOK_MS = 5000;
const READ_MS = 15_000;
/** More than this between two Frames was not watched (a PC that slept): the count starts again. */
const LONGEST_LOOK_GAP_MS = 15_000;
/** A Heartbeat has to be this much newer than the picture to show that the game ran behind it. */
const HEARTBEAT_NEWER_MS = 5000;
/** Added to the longest gap between two writes of the Local save, once for the game and once to spare. */
const LIMIT_MARGIN_MS = 30_000;
/** The write gap taken while no Local save could be read: a guess, about that of the one measured (177 s). */
const UNKNOWN_WRITE_GAP_MS = 180_000;
/** After the resize the game has to stay as it is this long to count as not woken. */
const AFTER_RESIZE_MS = 10_000;
/** The resize itself can change a Frame or two; a game that woke keeps changing. */
const AWAKE_CHANGES = 3;

/** What proved a Frozen game. */
export type FreezeProof = {
  /** The last look: which start of the game, and the Frame it still shows. */
  readonly picture: StillPicture;
  /** Since when the picture stood still, epoch ms: when the game froze. A
   *  resize can have changed the Frame since, so `picture.since` may be later. */
  readonly since: number;
  /** The Local save as last read: who was in play, and the names. */
  readonly save: LocalSave;
  /** The last resize did not go through, so it is not known whether one wakes
   *  this game. */
  readonly resizeFailed: boolean;
};

export type FreezeCheckDeps = {
  control: Pick<
    GameControl,
    "onPictureStill" | "stillPicture" | "resizeWindow"
  >;
  /** A Game that no Freeze check holds, for the look at the main menu. */
  game: () => Pick<Game, "look">;
  /** Opens the reader of the Local save; each Freeze check opens one of its own. */
  openLocalSave: () => LocalSaveThread;
  /** Shows the check to the player; null when it ended and the Run goes on. */
  publish: (checking: CheckingGame | null) => void;
  /**
   * The game is a Frozen game. The Run stays held until this resolves or the
   * Run is cancelled; it takes over what the player is shown.
   */
  onProof: (proof: FreezeProof) => Promise<void>;
  /** The time is over and there can be no proof. Held and shown as in `onProof`. */
  onNoProof: (
    because: NoProofCause,
    picture: StillPicture,
    since: number
  ) => Promise<void>;
};

/** The Run of a Queue item under the Freeze check. */
export type WatchedRun = {
  /** The Run's Game; each call waits while a check goes on. */
  game: Game;
  /**
   * The Script has ended. Resolves once it is known what that counts for: at
   * once, or after a check. Never rejects.
   */
  ended: (how: "completed" | "failed" | "cancelled") => Promise<void>;
};

type End =
  | { kind: "moved"; woke?: true }
  | { kind: "runs" }
  /** No Frame to be had (a Closed game, a minimized window): the Run meets that itself. */
  | { kind: "no-picture" }
  | { kind: "proven"; proof: FreezeProof }
  | { kind: "no-proof"; because: NoProofCause };

/** A still picture as told apart from the same one seen again later. */
type Still = Pick<StillPicture, "frame" | "since">;

const isSame = (a: Still | null, b: Still): boolean =>
  a !== null && a.frame === b.frame && a.since === b.since;

/** Finds out whether the picture stands still, past any hiccup; null when it does not. */
type Opening = (tools: Tools) => Promise<StillPicture | null>;

/** The waits of one check; each rejects at once when its Run is cancelled. */
type Tools = {
  look: () => Promise<StillPicture>;
  wait: (ms: number) => Promise<void>;
  orStop: <T>(work: Promise<T>) => Promise<T>;
};

type Log = (level: "log" | "warn" | "error", message: string) => void;

const toolsFor = (
  control: Pick<GameControl, "stillPicture">,
  token: CancellationToken
): Tools => {
  const stopped = new Promise<never>((_, reject) => {
    token.onCancel(() => reject(new OperationCancelledError()));
  });
  stopped.catch(() => {});
  const orStop: Tools["orStop"] = (work) => Promise.race([work, stopped]);
  return {
    orStop,
    look: () => orStop(control.stillPicture()),
    wait: (ms) => orStop(delay(ms, token)),
  };
};

/** The Run's Game, each call behind `hold` while that gives something to wait for. */
const holdGame = (game: Game, hold: () => Promise<void> | null): Game =>
  Object.fromEntries(
    Object.entries(game).map(([name, call]) => [
      name,
      (...args: unknown[]) => {
        const send = () => (call as (...a: unknown[]) => unknown)(...args);
        const held = hold();
        return held === null ? send() : held.then(send);
      },
    ])
  ) as Game;

export const createFreezeCheck = (deps: FreezeCheckDeps) => {
  const { control } = deps;
  /** The checks and what they lead to belong to no Run, whoever set them off. */
  const outsideRuns = AsyncLocalStorage.snapshot();
  /** The last still picture the backend told of. It tells of each only once,
   *  so one that came while no Queue item ran waits here for the next. */
  let told: Still | null = null;
  /** The game was seen to run behind this one: it raises no second suspicion. */
  let cleared: Still | null = null;
  let suspectWatched: (() => void) | null = null;

  control.onPictureStill(({ frame, since }) => {
    told = { frame, since };
    suspectWatched?.();
  });

  const isStillAsTold =
    (still: Still, lookFirst: boolean): Opening =>
    async ({ look, wait }) => {
      let picture: StillPicture | null = null;
      if (lookFirst) {
        picture = await look();
      }
      if (picture === null || isSame(still, picture)) {
        await wait(MOVES_WITHIN_MS);
        picture = await look();
      }
      if (isSame(still, picture)) {
        return picture;
      }
      if (isSame(told, still)) {
        told = null;
      }
      return null;
    };

  /** For a Run that ended before the 10 s were over: they are waited out. */
  const isStillSince =
    (latest: number, waitFirstMs: number): Opening =>
    async ({ look, wait }) => {
      if (waitFirstMs > 0) {
        await wait(waitFirstMs);
      }
      const picture = await look();
      if (picture.since > latest || isSame(cleared, picture)) {
        return null;
      }
      for (;;) {
        const left = picture.since + SUSPICION_MS - Date.now();
        if (left <= 0) {
          return picture;
        }
        await wait(Math.min(FAST_LOOK_MS, left));
        if (!isSame(picture, await look())) {
          return null;
        }
      }
    };

  /** From the suspicion to its end. Rejects only when the Run is cancelled. */
  const watchPicture = async (
    first: StillPicture,
    localSave: LocalSaveThread,
    token: CancellationToken,
    { look, wait, orStop }: Tools,
    log: Log
  ): Promise<End> => {
    const { since } = first;
    const openedAt = Date.now();
    let picture = first;
    /** The last Frame, and the first of the time watched without a gap. */
    let seenAt = openedAt;
    let countFrom = openedAt;
    let failingSince: number | null = null;
    let readAt: number | null = null;
    let reading: LocalSaveReading | null = null;
    let writeGapMs = UNKNOWN_WRITE_GAP_MS;
    let heartbeat: number | null = null;
    /** The earliest the clock ever said in this check; `since` itself
     *  unless the clock was set back. */
    let earliest = since;
    let isResized = false;
    let resizeFailed = false;

    const limitMs = (): number => writeGapMs + 2 * LIMIT_MARGIN_MS;
    const show = (): void =>
      deps.publish({
        kind: "checking",
        since,
        limitMs: countFrom - openedAt + limitMs(),
      });

    /** Reads the Local save; whether its Heartbeat shows that the game runs. */
    const readsRunning = async (): Promise<boolean> => {
      reading = await orStop(localSave.read(token));
      readAt = Date.now();
      if (!reading.ok) {
        return false;
      }
      const gap = longestWriteGapMs(reading.save.bytes);
      if (gap !== writeGapMs) {
        writeGapMs = gap;
        show();
      }
      const { heartbeat: read } = reading.save;
      // When the clock was set back, a Heartbeat written since then looks older
      // than the picture. One that rises is held against the earliest time seen
      // too: the last write from before a freeze can come this late, but is no
      // newer than either.
      const rose = heartbeat !== null && read > heartbeat;
      heartbeat = read;
      earliest = Math.min(earliest, readAt);
      return read > (rose ? earliest : since) + HEARTBEAT_NEWER_MS;
    };

    const nextLook = async (
      waitMs: number
    ): Promise<"same" | "changed" | "none" | "gone"> => {
      await wait(waitMs);
      let seen: StillPicture;
      try {
        seen = await look();
      } catch {
        token.throwIfCancelled();
        failingSince ??= Date.now();
        return Date.now() - failingSince > LONGEST_LOOK_GAP_MS
          ? "gone"
          : "none";
      }
      failingSince = null;
      const now = Date.now();
      earliest = Math.min(earliest, now);
      if (now - seenAt > LONGEST_LOOK_GAP_MS) {
        log(
          "log",
          `${seconds(now - seenAt)} s without a look; the count starts again`
        );
        countFrom = now;
        isResized = false;
        show();
      }
      seenAt = now;
      const same = isSame(picture, seen);
      picture = seen;
      return same ? "same" : "changed";
    };

    /** The last try before the verdict; null when it did not help. */
    const resize = async (): Promise<End | null> => {
      isResized = true;
      resizeFailed = false;
      const tellWoke = (answer: string): void =>
        log(
          "log",
          `the resize woke the game: ${resizeFailed ? "not known, it failed" : answer}`
        );
      try {
        await orStop(control.resizeWindow());
      } catch (error) {
        token.throwIfCancelled();
        resizeFailed = true;
        log("warn", `the resize failed - ${errorMessage(error)}`);
      }
      let changes = 0;
      let quietFrom = Date.now();
      while (Date.now() - quietFrom < AFTER_RESIZE_MS) {
        const seen = await nextLook(FAST_LOOK_MS);
        if (seen === "gone") {
          return { kind: "no-picture" };
        }
        if (!isResized) {
          return null;
        }
        if (seen === "changed") {
          quietFrom = Date.now();
          changes++;
          if (changes >= AWAKE_CHANGES) {
            tellWoke("yes");
            return { kind: "moved", woke: true };
          }
        }
      }
      tellWoke("no");
      return null;
    };

    show();
    for (;;) {
      const isReadDue = readAt === null || Date.now() - readAt >= READ_MS;
      if (isReadDue && (await readsRunning())) {
        return { kind: "runs" };
      }
      if (failingSince === null && seenAt - countFrom >= limitMs()) {
        if (await readsRunning()) {
          return { kind: "runs" };
        }
        const save = reading as LocalSaveReading | null;
        if (!save?.ok) {
          log("warn", `the Local save cannot be read - ${save?.detail}`);
          return { kind: "no-proof", because: "local-save" };
        }
        if (save.save.heartbeat < picture.process.startedAt) {
          return { kind: "no-proof", because: "no-character" };
        }
        try {
          if (await orStop(showsMainMenu(deps.game()))) {
            return { kind: "no-proof", because: "main-menu" };
          }
        } catch (error) {
          token.throwIfCancelled();
          log("warn", `the game cannot be looked at - ${errorMessage(error)}`);
          return { kind: "no-picture" };
        }
        // A PC that slept just now has not been watched, and the last read can
        // have made the limit longer: look again first.
        if (
          Date.now() - seenAt <= LONGEST_LOOK_GAP_MS &&
          seenAt - countFrom >= limitMs()
        ) {
          if (isResized) {
            return {
              kind: "proven",
              proof: { picture, since, save: save.save, resizeFailed },
            };
          }
          const end = await resize();
          if (end !== null) {
            return end;
          }
          continue;
        }
      }
      const seen = await nextLook(
        Date.now() - openedAt < FAST_LOOKS_FOR_MS ? FAST_LOOK_MS : LOOK_MS
      );
      if (seen === "changed") {
        return { kind: "moved" };
      }
      if (seen === "gone") {
        return { kind: "no-picture" };
      }
    }
  };

  const conclude = async (
    end: End,
    first: StillPicture,
    log: Log
  ): Promise<void> => {
    const stood = `after ${seconds(Date.now() - first.since)} s`;
    switch (end.kind) {
      case "moved":
        told = null;
        log("log", `the picture moves again ${stood}; the Run goes on`);
        break;
      case "runs":
        cleared = first;
        log(
          "log",
          `a newer Heartbeat: the game runs behind a still picture, ${stood}; the Run goes on`
        );
        break;
      case "no-picture":
        log("warn", `no Frame of the game any more, ${stood}; the Run goes on`);
        break;
      case "proven": {
        const lost = seconds(first.since - end.proof.save.heartbeat);
        log(
          "warn",
          `a Frozen game, ${stood}; the last Heartbeat was ${lost} s old when it froze`
        );
        return deps.onProof(end.proof);
      }
      case "no-proof":
        log("warn", `no proof possible, ${end.because}, ${stood}`);
        return deps.onNoProof(end.because, first, first.since);
    }
    deps.publish(null);
  };

  const check = async (
    token: CancellationToken,
    open: Opening,
    log: Log
  ): Promise<void> => {
    const tools = toolsFor(control, token);
    let first: StillPicture | null = null;
    let localSave: LocalSaveThread | null = null;
    try {
      try {
        first = await open(tools);
      } catch {
        // No Frame, or stopped: there is nothing to suspect.
      }
      if (first === null || token.isCancelled()) {
        return;
      }
      log(
        "warn",
        `the picture stands still since ${new Date(first.since).toISOString()}; the Run waits`
      );
      localSave = deps.openLocalSave();
      const end = await watchPicture(first, localSave, token, tools, log);
      token.throwIfCancelled();
      await conclude(end, first, log);
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        log("log", "stopped, the Run was cancelled");
      } else {
        log("error", `broke off - ${errorMessage(error)}; the Run goes on`);
      }
      deps.publish(null);
    } finally {
      localSave?.dispose();
    }
  };

  return {
    /**
     * Watches the Run of a Queue item. Call it inside the Run's context: the
     * log lines of its checks go into the Run's transcript.
     */
    watchRun: (run: GameRun): WatchedRun => {
      const { token } = run;
      const inRun = AsyncLocalStorage.snapshot();
      const log: Log = (level, message) =>
        inRun(() => logger[level](`freeze check: ${message}`));
      const cancelled = new Promise<void>((resolve) => {
        token.onCancel(resolve);
      });
      let checking: Promise<void> | null = null;

      const start = (open: Opening): void => {
        if (checking === null && !token.isCancelled()) {
          checking = outsideRuns(() => check(token, open, log)).finally(() => {
            checking = null;
          });
        }
      };

      const checksEnded = async (): Promise<void> => {
        while (checking !== null && !token.isCancelled()) {
          await Promise.race([checking, cancelled]);
        }
      };

      const suspect = (): void => {
        if (told !== null) {
          start(isStillAsTold(told, false));
        }
      };
      suspectWatched = suspect;
      if (told !== null && !isSame(cleared, told)) {
        start(isStillAsTold(told, true));
      }

      return {
        game: holdGame(run.game, () =>
          checking === null
            ? null
            : checksEnded().then(() => token.throwIfCancelled())
        ),
        ended: async (how) => {
          const now = Date.now();
          if (how === "failed") {
            start(isStillSince(now, MOVES_WITHIN_MS));
          } else if (how === "completed") {
            start(isStillSince(now - MOVES_WITHIN_MS, 0));
          }
          await checksEnded();
          if (suspectWatched === suspect) {
            suspectWatched = null;
          }
        },
      };
    },
  } as const;
};
