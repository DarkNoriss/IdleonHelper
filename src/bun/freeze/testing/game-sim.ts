// A stand-in for the game as a Freeze check meets it (#481): one model of the
// picture, the Local save and the game's process, which answers the Game, the
// GameControl and the reader of the Local save. Time is the test's fake clock.
//
// The sim itself fails the test at a forbidden step, so every case checks
// these: input between the suspicion and the end of the check (and after a
// proof), an exit cleanup on a picture that stands still, any close or start,
// and a reader of the Local save that is left open. Call
// `checkGameSims()` after each test.

import { jest } from "bun:test";
import type { Game, Target, Targets } from "../../game/game";
import { namedTargets, perTarget } from "../../game/game";
import type {
  GameControl,
  GameProcess,
  NamePicture,
  PictureStillEvent,
  StillPicture,
} from "../../game/game-control";
import type { GameAdapter } from "../../game/game-run";
import { GameError } from "../../game/protocol";
import {
  type LocalSaveProblem,
  type LocalSaveReading,
  longestWriteGapMs,
} from "../../local-save/local-save";
import type { LocalSaveThread } from "../../local-save/local-save-thread";
import { createFakeGame } from "../../scripts/_shared/testing/fake-game";

const HOUR = 3_600_000;
/** The size measured in #452; its longest write gap is about 177 s. */
const SAVE_BYTES = 5_150_000;
/** The backend reports a still picture after this long. */
const REPORT_MS = 10_000;
const HICCUP_MS = 1100;

type Scene = "map" | "main-menu";

/** The account's characters, in the order of the main menu; made up. */
export const SIM_NAMES = ["Mudkip", "Pebble", "Mudkid"] as const;
export type SimName = (typeof SIM_NAMES)[number];

const BUTTONS: Record<Scene, readonly string[]> = {
  map: ["ui/items", "ui/map", "ui/codex"],
  "main-menu": ["main-menu/play"],
};

export type SimOptions = {
  /** What one resize does to a Frozen game. */
  resize?: "nothing" | "changes-one-frame" | "wakes" | "fails";
  /** Called while the Local save is being read. */
  onRead?: () => void;
  /** Why the Local save cannot be read; it can when left out. */
  localSave?: LocalSaveProblem;
  saveBytes?: number;
  /** Who is in play; the first of `SIM_NAMES` when left out. */
  inPlay?: SimName;
  /** Who the Local save says is in play, when that is not who is. */
  inSave?: string;
  /** The bar at the bottom cannot be seen on the map. */
  noBar?: boolean;
  /** AUTO of the character in play; off when left out. */
  auto?: "on" | "off";
  /** The game was started and nobody picked a character since. */
  nobodyPicked?: boolean;
};

const sims: { faults: string[]; openReaders: () => number }[] = [];

/**
 * Throws when a sim made since the last call saw a forbidden step. For
 * `afterEach`, once the Queue has ended: then no case can leave it out.
 */
export const checkGameSims = (): void => {
  const faults = sims
    .splice(0)
    .flatMap((sim) => [
      ...sim.faults,
      ...(sim.openReaders() > 0 ? ["a Local save reader was left open"] : []),
    ]);
  if (faults.length > 0) {
    throw new Error(`game sim: ${faults.join("; ")}`);
  }
};

export const createGameSim = (options: SimOptions = {}) => {
  const bornAt = Date.now();
  const faults: string[] = [];
  const inputs: { op: string; at: number }[] = [];
  const looksAt: number[] = [];
  const readsAt: number[] = [];
  const cancelledRuns = new Set<string>();
  const listeners = new Set<(event: PictureStillEvent) => void>();
  const save = { problem: options.localSave ?? null };
  const writeGapMs = longestWriteGapMs(options.saveBytes ?? SAVE_BYTES);

  let process: GameProcess = {
    id: 7,
    startedAt: bornAt - 3 * HOUR,
  };
  let scene: Scene = "map";
  /** On the map: who is in play. On the main menu: who is picked there. */
  let shownName: SimName | null = options.inPlay ?? SIM_NAMES[0];
  let auto = options.auto ?? "off";
  let hasBar = options.noBar !== true;
  const namePictures = new WeakMap<NamePicture, SimName>();
  let isThere = true;
  let resizes = 0;
  let openReaders = 0;

  /** While the picture stands still: its Frame, and whether the loop runs on behind it. */
  let still: { frame: string; until: number } | null = null;
  /** The times the game's loop stood; the Heartbeat stands with it. */
  const stops: { from: number; until: number }[] = [];
  if (options.nobodyPicked) {
    stops.push({
      from: process.startedAt - HOUR,
      until: Number.POSITIVE_INFINITY,
    });
  }
  let pictures = 0;

  /** What the backend remembers of the picture, and what the app was shown of it. */
  let seen: (StillPicture & { reported: boolean }) | null = null;
  /** A still picture was reported and nothing has shown yet that the game runs. */
  let isSuspect = false;
  let isCleared = false;

  const isMoving = (): boolean => {
    if (still !== null && Date.now() >= still.until) {
      still = null;
    }
    return still === null;
  };

  const standStill = (until: number, loopStands: boolean): void => {
    const from = Date.now();
    still = { frame: `still-${pictures++}`, until };
    if (loopStands) {
      stops.push({ from, until });
    }
  };

  const wake = (): void => {
    still = null;
    for (const stop of stops) {
      stop.until = Math.min(stop.until, Date.now());
    }
  };

  /** The Heartbeat in the last write of the Local save before now. */
  const heartbeatOnDisk = (): number => {
    const written =
      bornAt + Math.floor((Date.now() - bornAt) / writeGapMs) * writeGapMs;
    return (
      stops.find((s) => s.from <= written && written < s.until)?.from ?? written
    );
  };

  const takeFrame = (): StillPicture => {
    const now = Date.now();
    if (!isThere) {
      isSuspect = false;
      throw new GameError("no-game-window", "Game window not found");
    }
    looksAt.push(now);
    const frame = isMoving() ? `moving-${now}` : still!.frame;
    if (still === null) {
      isSuspect = false;
    }
    if (seen?.frame !== frame || seen.process !== process) {
      seen = { frame, since: now, process, reported: false };
      isCleared = false;
    } else if (!seen.reported && now - seen.since >= REPORT_MS) {
      seen.reported = true;
      isSuspect = !isCleared;
      const event: PictureStillEvent = {
        event: "pictureStill",
        frame,
        since: seen.since,
      };
      for (const listener of listeners) {
        listener(event);
      }
    }
    return { frame, since: seen.since, process };
  };

  const fault = (what: string): never => {
    const at = Math.round((Date.now() - bornAt) / 1000);
    faults.push(`${what} at ${at} s`);
    throw new Error(`game sim: forbidden, ${what}`);
  };

  const input = async (op: string, isCleanup = false): Promise<void> => {
    if (isSuspect) {
      fault(`${op} during a Freeze check or after a proof`);
    }
    if (
      isCleanup &&
      !isCleared &&
      !isMoving() &&
      seen?.frame === still?.frame &&
      Date.now() - seen!.since >= HICCUP_MS
    ) {
      fault(`exit cleanup ${op} on a still picture`);
    }
    inputs.push({ op, at: Date.now() });
  };

  const sees = ({ image }: Target) =>
    BUTTONS[scene].includes(image) ||
    (scene === "map" && image === `ui/auto/auto_${auto}`)
      ? [{ x: 1, y: 1 }]
      : [];

  /** The name a place shows; null when it is not on the Frame. */
  const nameAt = (place: "bar" | "panel"): SimName | null => {
    takeFrame();
    const isThere =
      place === "bar" ? scene === "map" && hasBar : scene === "main-menu";
    return isThere ? shownName : null;
  };

  const create = (runId: string, isCleanup = false): Game => {
    const { game } = createFakeGame(sees);
    const stopIfCancelled = (): void => {
      if (cancelledRuns.has(runId)) {
        throw new GameError("cancelled", "cancelled");
      }
    };
    const looking =
      <A extends unknown[], R>(call: (...args: A) => Promise<R>) =>
      async (...args: A): Promise<R> => {
        stopIfCancelled();
        takeFrame();
        return call(...args);
      };
    const sending = (op: string) => async (): Promise<void> => {
      stopIfCancelled();
      await input(op, isCleanup);
    };
    return {
      ...game,
      look: looking(game.look as never) as Game["look"],
      classify: looking(game.classify),
      readSlots: looking(game.readSlots),
      readText: looking(game.readText),
      snapshot: looking(game.snapshot),
      waitFor: (async (
        target: Target | Targets,
        { timeoutMs = 5000, intervalMs = 100 } = {}
      ) => {
        const end = Date.now() + timeoutMs;
        for (;;) {
          stopIfCancelled();
          takeFrame();
          const isSeen = Object.values(namedTargets(target)).some(
            (t) => sees(t).length > 0
          );
          if (isSeen || Date.now() >= end) {
            return perTarget(target, (t) =>
              sees(t).map((point) => ({ point, score: 1 }))
            );
          }
          await new Promise((r) => setTimeout(r, intervalMs));
        }
      }) as Game["waitFor"],
      clickWhenSeen: async () => {
        await sending("clickWhenSeen")();
        return null;
      },
      click: sending("click"),
      clickAll: sending("clickAll"),
      drag: sending("drag"),
      dragFor: sending("dragFor"),
      scroll: sending("scroll"),
      hover: sending("hover"),
      key: sending("key"),
    };
  };

  const control: GameControl = {
    onPictureStill: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stillPicture: async () => takeFrame(),
    keepName: async () => {
      const name = nameAt("bar");
      if (name === null) {
        return null;
      }
      const picture: NamePicture = { kind: "name-picture" };
      namePictures.set(picture, name);
      return picture;
    },
    compareName: async (picture, place) => {
      const kept = namePictures.get(picture);
      if (kept === undefined) {
        throw new Error("game sim: this name was not kept here");
      }
      const name = nameAt(place);
      return name === null ? "none" : name === kept ? "same" : "other";
    },
    resizeWindow: async () => {
      resizes++;
      if (options.resize === "fails") {
        throw new GameError("internal", "the window did not move");
      }
      if (options.resize === "wakes") {
        wake();
      } else if (options.resize === "changes-one-frame" && still !== null) {
        still.frame = `still-${pictures++}`;
      }
    },
    closeGame: async () => fault("a close"),
    startGame: async () => fault("a start"),
  };

  const adapter: GameAdapter = {
    create: ({ runId }) => create(runId),
    cancel: (runId) => cancelledRuns.add(runId),
    cleanup: ({ runId }) => create(`${runId}:cleanup`, true),
  };

  const read = async (): Promise<LocalSaveReading> => {
    readsAt.push(Date.now());
    if (save.problem !== null) {
      return { ok: false, problem: save.problem, detail: "made up" };
    }
    const heartbeat = heartbeatOnDisk();
    options.onRead?.();
    if (seen !== null && heartbeat > seen.since + 5000) {
      isSuspect = false;
      isCleared = true;
    }
    return {
      ok: true,
      save: {
        heartbeat,
        cloudsaveTimer: 1,
        character: options.inSave ?? shownName,
        names: SIM_NAMES,
        bytes: options.saveBytes ?? SAVE_BYTES,
      },
    };
  };

  const sim = {
    control,
    adapter,
    /** A Game of no Run, for the app's own looks. */
    game: (): Game => create("app"),
    openLocalSave: (): LocalSaveThread => {
      openReaders++;
      return {
        read,
        dispose: () => {
          openReaders--;
        },
      };
    },
    /** The input the game got, in order. */
    inputs,
    /** When each Frame was taken, and each read of the Local save. */
    looksAt,
    readsAt,
    resizes: (): number => resizes,
    /** The forbidden steps so far; a test of the sim itself takes them out. */
    takeFaults: (): string[] => faults.splice(0),

    /** The game's loop stops for good. */
    freeze: (): void => standStill(Number.POSITIVE_INFINITY, true),
    /** The game's loop stops, then goes on by itself. */
    stall: (ms: number): void => standStill(Date.now() + ms, true),
    /** The picture stands still while the game runs behind it (a Frozen Frame). */
    freezeFrame: (ms = Number.POSITIVE_INFINITY): void =>
      standStill(Date.now() + ms, false),
    /** A Frozen game that moves after all. */
    wake,
    /** Now on the main menu, where no loop writes the Heartbeat. */
    toMainMenu: (): void => {
      scene = "main-menu";
      shownName = null;
      stops.push({ from: Date.now(), until: Number.POSITIVE_INFINITY });
    },
    /** Whether the Local save can be read from now on. */
    setLocalSave: (problem: LocalSaveProblem | null): void => {
      save.problem = problem;
    },
    /** The window is gone: no Frame of it any more. */
    vanish: (): void => {
      isThere = false;
    },
    /** The player picks another character; the game is the same one. */
    playerSwitchesTo: (name: SimName): void => {
      scene = "map";
      shownName = name;
      auto = "off";
    },
    /** The bar at the bottom of the map comes or goes. */
    showBar: (isShown: boolean): void => {
      hasBar = isShown;
    },
    /** The player starts the game anew and picks a character: the one that was
     *  in play when nobody is named. */
    playerRestarts: (name: SimName = options.inPlay ?? SIM_NAMES[0]): void => {
      wake();
      isThere = true;
      scene = "map";
      shownName = name;
      auto = "off";
      process = { id: process.id + 1, startedAt: Date.now() };
      isSuspect = false;
    },
    /** The player stops a Run himself, so what follows is not the app's own idea. */
    playerActs: (): void => {
      isSuspect = false;
      isCleared = true;
    },
    /** The PC sleeps: the clock jumps and nothing ran meanwhile. */
    sleepPc: (ms: number): void => {
      jest.setSystemTime(Date.now() + ms);
    },
  } as const;
  sims.push({ faults, openReaders: () => openReaders });
  return sim;
};

export type GameSim = ReturnType<typeof createGameSim>;
