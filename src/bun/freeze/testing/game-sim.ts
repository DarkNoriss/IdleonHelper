// A stand-in for the game as a Freeze check meets it (#481): one model of the
// picture, the Local save and the game's process, which answers the Game, the
// GameControl and the reader of the Local save. Time is the test's fake clock.
//
// The sim itself fails the test at a forbidden step, so every case checks
// these. Of any Run:
// - input between the suspicion and the end of the check, and after a proof;
// - an exit cleanup on a picture that stands still;
// - input of any Run but the restart's until the right character is in play;
// - a reader of the Local save that is left open.
// Of the restart:
// - a first close of anything but the process and Frame of a proof;
// - a later close, in the same restart, of anything but a game the app itself
//   started that never came in play, and a fourth close;
// - a start while the game is there, or that the app did not close;
// - a click on a game the player started, or on the map (the Players screen,
//   the X of a message from Lava and AUTO of the right character aside);
// - on the main menu a second click on the picked character, a click on an
//   empty place or in the bottom left corner, and Play while another name is
//   picked.
// Call `checkGameSims()` after each test.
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
import { delay } from "../../utils/cancellation-token";

const HOUR = 3_600_000;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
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
/** Measured in #458: a close that is asked, or forced after the 10 s, Steam
 *  letting go, and the new process and window. */
const ASKED_MS = 1000;
const FORCED_MS = 10_900;
const NOT_CLOSED_MS = 20_000;
const STEAM_LETS_GO_MS = 3300;
const PROCESS_MS = 800;
const WINDOW_MS = 1300;
/** The backend's limits for a start (StartLimits of GameSteps.cs). */
const NO_PROCESS_MS = 60_000;
const NO_WINDOW_MS = 30_000;
const MAX_CLOSES = 3;
/** From the ask to the last look of a close: a picture that moves is another
 *  one by then. */
const LAST_LOOK_MS = 100;
/** From the picture to the main menu; not measured. */
const LOADING_MS = 8000;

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
/** The message from Lava as its Target is seen, and its X. */
const LAVA_AT: Point = { x: 420, y: 60 };
const LAVA_X: Point = { x: 481, y: 60 };
const AUTO_AT: Point = { x: 640, y: 540 };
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
  /** The last write before the game's loop stops reaches the disk only when
   *  the next one was due; at once when left out. */
  lateWrite?: boolean;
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
  /** How many of the first clicks on AUTO are lost. */
  lostAutoClicks?: number;
  /** A message from Lava comes this long after the app's Play led to the map. */
  lavaAfterMs?: number;
  /** How many of the first clicks on its X do nothing. */
  lostLavaClicks?: number;
  /** The game was started and nobody picked a character since. */
  nobodyPicked?: boolean;
  /** How many of the first clicks on a character of the main menu are lost. */
  lostPicks?: number;
  /** How many of the first presses of the arrow to the next page are lost. */
  lostNexts?: number;
  /** How many of the first presses of Play do nothing. */
  deadPlays?: number;
  /** How the game takes a close; asked when left out. */
  close?: "asked" | "forced" | "not-closed" | "no-rights";
  /** What Steam does with a start; `asks`: it asks something and starts nothing. */
  steam?: "starts" | "missing" | "asks" | "no-window";
  /** How many resizes a new window needs before it shows a picture; 1. */
  blackUntil?: number;
  /** How long a new game loads before its main menu. */
  loadingMs?: number;
  /** The picture stands still while the game loads; it moves when left out. */
  loadingStands?: boolean;
  /** Play leads nowhere: the game loads on. */
  stuckAfterPlay?: boolean;
  /** Called when the app does this, before it takes effect. */
  onAsk?: (op: "keepName" | "closeGame" | "startGame") => void;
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
  let lostNexts = options.lostNexts ?? 0;
  let deadPlays = options.deadPlays ?? 0;
  let auto = options.auto ?? "off";
  let lostAutoClicks = options.lostAutoClicks ?? 0;
  /** From when on a message from Lava is there; null without one. */
  let lavaFrom: number | null = null;
  let lostLavaClicks = options.lostLavaClicks ?? 0;
  const keptFrames: { path: string; scene: Scene; at: number }[] = [];
  let hasBar = options.noBar !== true;
  const namePictures = new WeakMap<NamePicture, string>();
  let isThere = true;
  let startedBy: "player" | "app" = "player";
  /** What the app may still change of how close and start go. */
  const does = {
    close: options.close ?? "asked",
    steam: options.steam ?? "starts",
    blackUntil: options.blackUntil ?? 1,
    loadingMs: options.loadingMs ?? LOADING_MS,
    stuckAfterPlay: options.stuckAfterPlay ?? false,
    loadingStands: options.loadingStands ?? false,
  };
  /** Resizes the new window still needs before it shows a picture. */
  let blackLeft = 0;
  /** Every start of the game and Frame it stood still at in a suspicion. */
  const suspected: { process: GameProcess; frame: string }[] = [];
  const restartRuns = new Set<string>();
  const closesAt: number[] = [];
  const startsAt: number[] = [];
  const resizesAt: number[] = [];
  /** The closes of the Game restart that is not over yet. */
  let closes = 0;
  /** A character was in play in this start of the game. */
  let wasInPlay = true;
  /** The app closed the game and has not started it since. */
  let isAppsToStart = false;
  /** Steam was asked and the window is not there yet. */
  let isComing = false;
  /** Who has to be in play before any Run but the restart's may send input. */
  let awaited: string | null = null;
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
  let seen: (StillPicture & { upSince: number; reported: boolean }) | null =
    null;
  /** By how much the PC's clock was set back; the backend counts without it. */
  let setBackMs = 0;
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
    const now = Date.now();
    const stopped = stops.find((s) => s.from <= now && now < s.until);
    if (stopped !== undefined && !options.lateWrite) {
      return stopped.from;
    }
    const written =
      bornAt + Math.floor((now - bornAt) / writeGapMs) * writeGapMs;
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
    if (blackLeft > 0) {
      isSuspect = false;
      throw new GameError("internal", "the captured Frame is all black");
    }
    looksAt.push(now);
    const frame = isMoving() ? `moving-${now}` : still!.frame;
    if (still === null) {
      isSuspect = false;
    }
    if (seen?.frame !== frame || seen.process !== process) {
      const upSince = now + setBackMs;
      seen = { frame, since: now, process, upSince, reported: false };
      isCleared = false;
    } else if (!seen.reported && now + setBackMs - seen.upSince >= REPORT_MS) {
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
    if (isSuspect) {
      suspected.push({ process, frame });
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
    runId: string,
    isCleanup = false,
    on?: string
  ): Promise<void> => {
    if (restartRuns.has(runId)) {
      if (startedBy === "player") {
        fault(`${op} of the restart on a game the player started`);
      }
      const isAllowed =
        on?.startsWith("ui/players") ||
        op === "key" ||
        on === "lava-x" ||
        (on === "auto" && shownName === awaited);
      if (scene === "map" && !isAllowed) {
        fault(`${op} of the restart on the map`);
      }
    } else if (awaited !== null) {
      if (scene !== "map" || !isThere || shownName !== awaited) {
        fault(`${op} of another Run before the right character is in play`);
      }
      awaited = null;
      closes = 0;
    }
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
    if (scene === "map" && image === `ui/auto/auto_${auto}`) {
      return [AUTO_AT];
    }
    if (image === "ui/message/lava_message") {
      return hasLava() ? [LAVA_AT] : [];
    }
    return BUTTONS[scene].includes(image) ? isSeen : [];
  };

  const hasLava = (): boolean =>
    scene === "map" && lavaFrom !== null && Date.now() >= lavaFrom;

  /** What a click on the map hits, of the things a restart may click. */
  const hitOnMap = (at: Point): "lava-x" | "auto" | undefined => {
    if (hasLava() && isNear(at, LAVA_X, 8, 8)) {
      return "lava-x";
    }
    return isNear(at, AUTO_AT) ? "auto" : undefined;
  };

  const clickOnMap = (on: ReturnType<typeof hitOnMap>): void => {
    if (on === "lava-x") {
      if (lostLavaClicks > 0) {
        lostLavaClicks--;
      } else {
        lavaFrom = null;
      }
    } else if (on === "auto") {
      if (lostAutoClicks > 0) {
        lostAutoClicks--;
      } else {
        auto = auto === "on" ? "off" : "on";
      }
    }
  };

  const toMap = (): void => {
    scene = "map";
    wasInPlay = true;
    for (const stop of stops) {
      stop.until = Math.min(stop.until, Date.now());
    }
  };

  /** The new game loads once its window shows a picture. */
  const load = (): void => {
    const loading = process;
    scene = "loading";
    if (does.loadingStands) {
      standStill(Number.POSITIVE_INFINITY, false);
    }
    if (does.loadingMs !== Number.POSITIVE_INFINITY) {
      setTimeout(() => {
        if (process === loading && isThere) {
          still = null;
          scene = "main-menu";
        }
      }, does.loadingMs);
    }
  };

  /** A new start of the game, on its way to the main menu. */
  const appears = (by: "player" | "app"): void => {
    wake();
    process = { id: process.id + 1, startedAt: Date.now() };
    startedBy = by;
    wasInPlay = false;
    isThere = true;
    isComing = false;
    isAppsToStart = false;
    isSuspect = false;
    page = 0;
    playersPage = null;
    shownName = null;
    auto = "off";
    stops.push({ from: Date.now(), until: Number.POSITIVE_INFINITY });
    scene = "loading";
    blackLeft = by === "app" ? does.blackUntil : 0;
    if (blackLeft === 0) {
      load();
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
      if (lostNexts > 0) {
        lostNexts--;
      } else if (names.length >= 6 * (page + 1)) {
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
        const played = process;
        const later = (ms: number, then: () => void) =>
          setTimeout(() => {
            if (process === played && isThere) {
              then();
            }
          }, ms);
        later(FADE_MS, () => {
          scene = "loading";
          if (does.loadingStands && does.stuckAfterPlay) {
            standStill(Number.POSITIVE_INFINITY, false);
          }
        });
        if (!does.stuckAfterPlay) {
          later(TO_MAP_MS, () => {
            toMap();
            if (options.lavaAfterMs !== undefined) {
              lavaFrom = Date.now() + options.lavaAfterMs;
            }
          });
        }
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
      await input(op, runId, isCleanup, on);
    };
    return {
      ...game,
      look: looking(
        async (target: Target, lookOptions?: { saveFrameTo?: string }) => {
          if (lookOptions?.saveFrameTo !== undefined) {
            const path = lookOptions.saveFrameTo;
            keptFrames.push({ path, scene, at: Date.now() });
          }
          return game.look(target);
        }
      ) as Game["look"],
      classify: looking(game.classify),
      readSlots: looking(game.readSlots),
      readText: looking(game.readText),
      readTexts: looking(game.readTexts),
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
        const onMap = scene === "map" ? hitOnMap(at) : undefined;
        await sending("click", on ?? onMap)();
        clickOnMap(onMap);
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
      options.onAsk?.("keepName");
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
      resizesAt.push(Date.now());
      if (blackLeft > 0) {
        blackLeft--;
        if (blackLeft === 0) {
          load();
        }
        return;
      }
      if (options.resize === "fails") {
        throw new GameError("internal", "the window did not move");
      }
      if (options.resize === "wakes") {
        wake();
      } else if (options.resize === "changes-one-frame" && still !== null) {
        still.frame = `still-${pictures++}`;
      }
    },
    closeGame: async (run, proof) => {
      options.onAsk?.("closeGame");
      if (closes >= MAX_CLOSES) {
        fault("a fourth close");
      }
      if (closes === 0) {
        if (
          !suspected.some(
            (s) => s.process === proof.process && s.frame === proof.frame
          )
        ) {
          fault("a close of a game or Frame that is not of a proof");
        }
      } else if (
        startedBy === "player" ||
        wasInPlay ||
        process !== proof.process
      ) {
        fault("a later close of a game that is not the app's or was in play");
      }
      await sleep(LAST_LOOK_MS);
      run.token.throwIfCancelled();
      if (does.steam === "missing") {
        throw new GameError("steam-missing", "Steam is not installed");
      }
      if (!isThere) {
        throw new GameError("no-game-window", "Game window not found");
      }
      if (does.close === "no-rights") {
        throw new GameError("no-rights", "it has more rights than the app");
      }
      if (process !== proof.process) {
        throw new GameError("other-process", "another start of the game");
      }
      if (takeFrame().frame !== proof.frame) {
        throw new GameError("other-frame", "another picture");
      }
      const isFirst = closes === 0;
      closes++;
      closesAt.push(Date.now());
      if (does.close === "not-closed") {
        await sleep(NOT_CLOSED_MS);
        throw new GameError("not-closed", "it is still there");
      }
      const isForced = does.close === "forced";
      await sleep(isForced ? FORCED_MS : ASKED_MS);
      if (isFirst) {
        awaited = shownName;
        rightName = hasBar ? shownName : null;
      }
      isThere = false;
      isAppsToStart = true;
      await delay(STEAM_LETS_GO_MS, run.token).catch(() => {});
      return {
        askMs: isForced ? 10_000 : ASKED_MS,
        forceMs: isForced ? FORCED_MS - 10_000 : null,
        forcedChildren: 0,
        steamMs: STEAM_LETS_GO_MS,
        steamStillCounts: false,
      };
    },
    startGame: async (run) => {
      options.onAsk?.("startGame");
      run.token.throwIfCancelled();
      if (isThere) {
        fault("a start while the game is there");
      }
      if (!isAppsToStart) {
        fault("a start of a game the app did not close");
      }
      if (does.steam === "missing") {
        throw new GameError("steam-missing", "Steam is not installed");
      }
      if (isComing) {
        throw new GameError("already-running", "the game runs already");
      }
      startsAt.push(Date.now());
      if (does.steam === "asks") {
        await delay(NO_PROCESS_MS, run.token);
        throw new GameError("no-process", "Steam started nothing");
      }
      if (does.steam === "no-window") {
        await delay(NO_WINDOW_MS, run.token);
        throw new GameError("no-window", "no window");
      }
      const comes = Promise.withResolvers<void>();
      isComing = true;
      setTimeout(() => {
        appears("app");
        comes.resolve();
      }, WINDOW_MS);
      await Promise.race([comes.promise, delay(2 * WINDOW_MS, run.token)]);
      return {
        process,
        processMs: PROCESS_MS,
        windowMs: WINDOW_MS,
        steamWasRunning: true,
        steamUpdated: false,
        sessionConnected: false,
      };
    },
  };

  const adapter: GameAdapter = {
    create: ({ runId }) => {
      // An item that starts over has the id of its Run that was cancelled.
      cancelledRuns.delete(runId);
      return create(runId);
    },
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
    // On the clock as it was before it was set back, as `upSince` is.
    if (seen !== null && heartbeat + setBackMs > seen.upSince + 5000) {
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

    /** When the app closed and started the game, and resized its window. */
    closesAt,
    startsAt,
    resizesAt,
    /** How close and start go from now on. */
    does,
    /** This Run is the restart's. */
    isRestart: (runId: string): void => void restartRuns.add(runId),
    /** Somebody answers Steam: the game the app asked for comes after all. */
    steamAnswers: (): void => appears("app"),
    /** The game of the restart was ended by somebody: the app may start it. */
    isAppsAgain: (): void => {
      isAppsToStart = true;
      isSuspect = false;
    },
    /** The player starts the closed game: it goes to its main menu. */
    playerStarts: (): void => appears("player"),
    /** The player says to go on with whoever is in play. */
    playerAllowsAnyone: (): void => {
      awaited = null;
      closes = 0;
    },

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
    /** The next presses of the arrow to the next page are lost. */
    loseNexts: (count: number): void => {
      lostNexts = count;
    },
    /** Who is in play, or picked on the main menu. */
    shows: (): { scene: Scene; name: string | null } => ({
      scene,
      name: shownName,
    }),
    auto: (): "on" | "off" => auto,
    /** The Frames that were kept, in order. */
    keptFrames,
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
      wasInPlay = true;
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
      startedBy = "player";
      wasInPlay = true;
      isAppsToStart = false;
      isSuspect = false;
    },
    /** The player stops a Run himself, so what follows is not the app's own idea. */
    playerActs: (): void => {
      isSuspect = false;
      isCleared = true;
    },
    /** The PC's clock is set back while everything runs on. */
    setClockBack: (ms: number): void => {
      setBackMs += ms;
      jest.setSystemTime(Date.now() - ms);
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
