// A stand-in for the game as a Freeze check meets it (#481): one model of the
// picture, the Local save and the game's process, which answers the Game, the
// GameControl and the reader of the Local save. Time is the test's fake clock.
//
// The sim itself fails the test at a forbidden step, so every case checks
// these: input between the suspicion and the end of the check (and after a
// proof), an exit cleanup on a picture that stands still, any close or start,
// a reader of the Local save that is left open, and on the main menu a second
// click on the picked character, a click on an empty place or in the bottom left
// corner, and Play while another name is picked. Call `checkGameSims()` after
// each test.
//
// Its main menu does what the game's code does (`SceneEvents_10`, build
// 27539087): an arrow clears the pick only when it turns the page, there is an
// empty last page after a full one, and the picked character's feet are hidden.

import { jest } from "bun:test";
import type { Game, Point, Target, Targets } from "../../game/game";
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
import { Key } from "../../scripts/keys";

const HOUR = 3_600_000;
/** The size measured in #452; its longest write gap is about 177 s. */
const SAVE_BYTES = 5_150_000;
/** The backend reports a still picture after this long. */
const REPORT_MS = 10_000;
const HICCUP_MS = 1100;

/** After a pick, until the panel shows it (guess: within one look live). */
const PANEL_MS = 300;
/** Measured in #458: from Play to the fade out, and to the map. */
const FADE_MS = 400;
const TO_MAP_MS = 5700;

type Scene = "map" | "main-menu" | "loading";

/** The account's characters, in the order of the main menu; made up. */
export const SIM_NAMES: readonly string[] = ["Mudkip", "Pebble", "Mudkid"];

const BUTTONS: Record<Scene, readonly string[]> = {
  map: ["ui/items", "ui/map", "ui/codex", "ui/players"],
  "main-menu": ["main-menu/play"],
  loading: [],
};

// Where things stand on a Frame, written down here once more on purpose: a
// wrong point in the app must not be right in the sim.
const FEET_X = [68, 194, 320, 446, 572, 698];
const FEET_Y = 459;
const PLAYING_AT: readonly Point[] = [195, 330].flatMap((y) =>
  [320, 510, 690].map((x) => ({ x, y }))
);
const isNear = (a: Point, b: Point, dx = 30, dy = 20): boolean =>
  Math.abs(a.x - b.x) <= dx && Math.abs(a.y - b.y) <= dy;

export type SimOptions = {
  /** What one resize does to a Frozen game. */
  resize?: "nothing" | "changes-one-frame" | "wakes" | "fails";
  /** Called while the Local save is being read. */
  onRead?: () => void;
  /** Why the Local save cannot be read; it can when left out. */
  localSave?: LocalSaveProblem;
  saveBytes?: number;
  /** The account's characters; `SIM_NAMES` when left out. */
  names?: readonly string[];
  /** Who is in play; the first of the names when left out. */
  inPlay?: string;
  /** Who the Local save says is in play, when that is not who is. */
  inSave?: string;
  /** The bar at the bottom cannot be seen on the map. */
  noBar?: boolean;
  /** AUTO of the character in play; off when left out. */
  auto?: "on" | "off";
  /** The game was started and nobody picked a character since. */
  nobodyPicked?: boolean;
  /** How many of the first clicks on a character of the main menu are lost. */
  lostPicks?: number;
  /** How many of the first presses of Play do nothing. */
  deadPlays?: number;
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
  const inputs: { op: string; at: number; on?: string }[] = [];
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
  const names = options.names ?? SIM_NAMES;
  /** On the map: who is in play. On the main menu: who is picked there. */
  let shownName: string | null = options.inPlay ?? names[0]!;
  /** From when on the main menu's panel shows who is picked. */
  let panelFrom = 0;
  /** The page of the main menu, and that of the Players screen while it is open. */
  let page = 0;
  let playersPage: number | null = null;
  /** The only one Play may be pressed on; null when its name could not be kept. */
  let rightName: string | null = null;
  let lostPicks = options.lostPicks ?? 0;
  let deadPlays = options.deadPlays ?? 0;
  let auto = options.auto ?? "off";
  let hasBar = options.noBar !== true;
  const namePictures = new WeakMap<NamePicture, string>();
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

  const input = async (
    op: string,
    isCleanup = false,
    on?: string
  ): Promise<void> => {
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
    inputs.push({ op, at: Date.now(), ...(on === undefined ? {} : { on }) });
  };

  const isOnPage = (index: number, shown: number): boolean =>
    index !== -1 && Math.floor(index / 6) === shown;

  const sees = ({ image }: Target): Point[] => {
    const isSeen = [{ x: 1, y: 1 }];
    if (scene === "main-menu" && image === "main-menu/player_feet") {
      return FEET_X.flatMap((x, slot) => {
        const name = names[page * 6 + slot];
        return name === undefined || name === shownName
          ? []
          : [{ x, y: FEET_Y }];
      });
    }
    if (playersPage !== null) {
      switch (image) {
        case "ui/players/player_menu_and_cloudsave":
        case "ui/players/page_back":
        case "ui/players/page_next":
          return isSeen;
        case "ui/players/currently_playing": {
          const index = names.indexOf(shownName ?? "");
          return isOnPage(index, playersPage) ? [PLAYING_AT[index % 6]!] : [];
        }
      }
    }
    return BUTTONS[scene].includes(image) ||
      (scene === "map" && image === `ui/auto/auto_${auto}`)
      ? isSeen
      : [];
  };

  const toMap = (): void => {
    scene = "map";
    for (const stop of stops) {
      stop.until = Math.min(stop.until, Date.now());
    }
  };

  /** What a click on the main menu does; the name of what it hit. */
  const clickOnMenu = (at: Point): string => {
    const slot = FEET_X.findIndex((x) => isNear(at, { x, y: FEET_Y }, 41, 45));
    if (slot !== -1) {
      const index = page * 6 + slot;
      const name = names[index];
      if (name === undefined) {
        return fault(`a click on the empty place ${index}`);
      }
      if (name === shownName) {
        return fault(`a second click on the picked place ${index}`);
      }
      if (lostPicks > 0) {
        lostPicks--;
      } else {
        shownName = name;
        panelFrom = Date.now() + PANEL_MS;
      }
      return `place ${index}`;
    }
    if (isNear(at, { x: 817, y: 539 })) {
      if (page > 0) {
        page--;
        shownName = null;
      }
      return "back";
    }
    if (isNear(at, { x: 918, y: 538 })) {
      if (names.length >= 6 * (page + 1)) {
        page++;
        shownName = null;
      }
      return "next";
    }
    if (isNear(at, { x: 910, y: 423 })) {
      if (shownName !== null && rightName !== null && shownName !== rightName) {
        return fault("Play while another name is picked");
      }
      if (deadPlays > 0) {
        deadPlays--;
      } else if (shownName !== null) {
        setTimeout(() => {
          scene = "loading";
        }, FADE_MS);
        setTimeout(toMap, TO_MAP_MS);
      }
      return "play";
    }
    return at.x < 370 && at.y > 476
      ? fault("a click in the bottom left corner of the main menu")
      : "nothing";
  };

  /** What a click on something seen by its picture does. */
  const clickOnImage = (image: string): void => {
    const pages = Math.floor(names.length / 6);
    if (image === "ui/players" && scene === "map") {
      // Not on the first page, so that whoever counts from it has to go there.
      playersPage = pages;
    } else if (playersPage !== null && image === "ui/players/page_back") {
      playersPage = Math.max(0, playersPage - 1);
    } else if (playersPage !== null && image === "ui/players/page_next") {
      playersPage = Math.min(pages, playersPage + 1);
    }
  };

  /** The name a place shows; null when it is not on the Frame. */
  const nameAt = (place: "bar" | "panel"): string | null => {
    takeFrame();
    const isThere =
      place === "bar"
        ? scene === "map" && hasBar
        : scene === "main-menu" && Date.now() >= panelFrom;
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
    const sending = (op: string, on?: string) => async (): Promise<void> => {
      stopIfCancelled();
      await input(op, isCleanup, on);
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
      clickWhenSeen: async (target) => {
        await sending("clickWhenSeen", target.image)();
        const [point] = sees(target);
        if (point === undefined) {
          return null;
        }
        clickOnImage(target.image);
        return { point, score: 1 };
      },
      click: async (at) => {
        stopIfCancelled();
        const on =
          scene === "main-menu" && !isSuspect ? clickOnMenu(at) : undefined;
        if (playersPage !== null) {
          fault(
            "a click on the Players screen, which can switch the character"
          );
        }
        await sending("click", on)();
      },
      clickAll: sending("clickAll"),
      drag: sending("drag"),
      dragFor: sending("dragFor"),
      scroll: sending("scroll"),
      hover: sending("hover"),
      key: async (key) => {
        await sending("key")();
        if (key === Key.ESCAPE) {
          playersPage = null;
        }
      },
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
      const kept = picture === null ? null : namePictures.get(picture);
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
        names,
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
    /** The input the game got, in order; `on` is what it hit on the main menu, or the picture it went for. */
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
      rightName = hasBar ? shownName : null;
      scene = "main-menu";
      page = 0;
      shownName = null;
      stops.push({ from: Date.now(), until: Number.POSITIVE_INFINITY });
    },
    /** The player picks one on the main menu, or is through to the map. */
    playerPicks: (name: string): void => {
      page = Math.floor(names.indexOf(name) / 6);
      shownName = name;
      panelFrom = Date.now();
    },
    playerPresses: toMap,
    /** The next clicks on a character of the main menu are lost. */
    losePicks: (count: number): void => {
      lostPicks = count;
    },
    /** Who is in play, or picked on the main menu. */
    shows: (): { scene: Scene; name: string | null } => ({
      scene,
      name: shownName,
    }),
    isPlayersOpen: (): boolean => playersPage !== null,
    /** Whether the Local save can be read from now on. */
    setLocalSave: (problem: LocalSaveProblem | null): void => {
      save.problem = problem;
    },
    /** The window is gone: no Frame of it any more. */
    vanish: (): void => {
      isThere = false;
    },
    /** The player picks another character; the game is the same one. */
    playerSwitchesTo: (name: string): void => {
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
    playerRestarts: (name: string = options.inPlay ?? names[0]!): void => {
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
