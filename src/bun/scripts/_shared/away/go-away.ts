// The one way to the place of a Script's work (ADR 0111): the character is
// taken there only when it is not there already, AUTO goes off, the work is
// done, and the panels are closed. It stays there: nothing brings it back.

import { errorMessage } from "../../../../shared/error-message";
import { townOf } from "../../../../shared/world-map/maps";
import {
  NO_TELEPORT_TEXT,
  noTeleportReason,
  openWorlds,
} from "../../../../shared/world-map/reach";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { Game } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { keepAuto, readAuto } from "../../game-nav/auto";
import {
  isOnMap,
  type OnMap,
  teleportTo,
  type Teleporter,
  type Whereabout,
} from "../../game-nav/teleport";
import { type Arrival, createTravel } from "../../game-nav/travel";
import { GameMenuOpen, isCovered } from "../../game-nav/world-map";
import { FrozenFrames } from "../back-off";
import { UnfinishedGameStands } from "../unfinished-game";
import { type AwayLog, mapName } from "./away";

export type AwayDeps = {
  game: Game;
  log: AwayLog;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
  /** Also closes the Script's own screen. */
  clearScreen: Teleporter["clearScreen"];
};

/** The town `goToTown` goes to. */
const TOWN = townOf(7);

/** Whether the Run ends where it is: a stop, Frames that show nothing, and an
 *  unfinished Minehead game, which takes every click for its own. */
export const endsHere = (error: unknown): boolean =>
  error instanceof OperationCancelledError ||
  error instanceof FrozenFrames ||
  error instanceof UnfinishedGameStands;

/** The character on its way to the work. */
export type Away = {
  /** The map it stands on: by the Save until the world map told. */
  map: () => number | null;
  /** Teleports it one step; null once it stands on `map`. Sends no TELEPORT when
   *  it stood there already, when the map cannot be selected ("closed"), or
   *  when the world map does not read ("unread"). */
  go: (map: number) => Promise<"closed" | "unread" | "stayed" | null>;
  /** Takes it to `map` by the travel helper (ADR 0118), which looks where a
   *  TELEPORT ended. AUTO goes off once the character is there. */
  travelTo: (map: number) => Promise<Arrival>;
  /** The map it is on, by the world map. */
  whereAmI: () => Promise<Whereabout>;
  /** Whether the game has it on `map`, by the world map. */
  lookOn: (map: number) => Promise<OnMap>;
  /** AUTO off, once a Run, for work that goes on though no arrival was seen. */
  autoIsOff: () => Promise<void>;
  /** A look had it elsewhere than `map` says: the next `go` teleports, or
   *  sees by the world map that it is there. */
  isLost: () => void;
  /** Takes it to the World 7 town. When that cannot be told the work goes on:
   *  its own screen, which opens only there, is the proof. */
  goToTown: () => Promise<void>;
};

/** When AUTO goes off: once the character is there, or before the first
 *  TELEPORT. This one word changes it for every Script (ADR 0111). */
const AUTO_OFF: "on-arrival" | "before-teleport" = "on-arrival";

export type Journey = {
  /** For the tests of both orders; else `AUTO_OFF`. */
  autoOff?: "on-arrival" | "before-teleport";
  /** By the newest Save. */
  whereabouts: Whereabouts;
  /** What a stop leaves undone, for the log; "" for nothing. */
  left?: () => string;
};

/** Where the character is by the newest Save; throws why it is not known. */
export const whereaboutsNow = ({
  save,
  savedOf,
}: {
  save: RunSave;
  savedOf: (snapshot: SaveSnapshot) => { whereabouts: Whereabouts } | string;
}): Whereabouts => {
  const latest = save.latest();
  const saved =
    latest === null
      ? "there is no Save yet, sign in to sync one"
      : savedOf(latest);
  if (typeof saved === "string") {
    throw new Error(saved);
  }
  return saved.whereabouts;
};

/** The one place that sees to AUTO, once a Run: put off and read back as off.
 *  Nothing turns it on again. */
const putAutoOff = async (deps: AwayDeps): Promise<void> => {
  const { log } = deps;
  if ((await readAuto(deps.game)) === "off") {
    log("info", "AUTO is off already");
    return;
  }
  await keepAuto(deps, "off");
  log("info", "AUTO was on: turned off");
};

/**
 * Does `work`, which takes the character where it needs it, and closes the
 * panels, also when the work fails. AUTO goes off by `AUTO_OFF`. The character
 * stays where it is then. A stop, Frozen Frames and an unfinished Minehead game
 * get no more input. Under a game menu that does not close nothing is done
 * (#749).
 */
export const goAway = async (
  deps: AwayDeps,
  { whereabouts, left, autoOff = AUTO_OFF }: Journey,
  work: (away: Away) => Promise<void>
): Promise<void> => {
  const { log, clearScreen } = deps;
  const teleporter: Teleporter = {
    ...deps,
    clearScreen: async () => {
      if (!(await clearScreen())) {
        throw new GameMenuOpen(
          "the character does not leave its map: the game menu is still open"
        );
      }
      return true;
    },
    worlds: openWorlds(whereabouts),
  };
  const forbidden = noTeleportReason(whereabouts);
  const noTrip = forbidden === null ? null : NO_TELEPORT_TEXT[forbidden];

  let at = whereabouts.currentMap;
  let isSure = false;
  const named = (): string =>
    at === null
      ? "a map that is not known"
      : `${mapName(at)}${isSure ? "" : " by the Save"}`;
  /** Where a TELEPORT goes that is not seen to have worked. */
  let goesTo: number | null = null;
  const place = (): string =>
    goesTo === null ? named() : `${named()}, or on ${mapName(goesTo)}`;
  const standsOn = (map: number): void => {
    at = map;
    isSure = true;
    goesTo = null;
  };

  let isAutoOff = false;
  const autoIsOff = async (): Promise<void> => {
    if (!isAutoOff) {
      await putAutoOff(deps);
      isAutoOff = true;
    }
  };

  const go: Away["go"] = async (map) => {
    if (isSure && at === map) {
      await autoIsOff();
      return null;
    }
    if (noTrip !== null) {
      throw new Error(noTrip);
    }
    goesTo = map;
    const went = await teleportTo(teleporter, map);
    if (went === "closed" || went === "unread" || went === "stayed") {
      goesTo = null;
      return went;
    }
    standsOn(map);
    await autoIsOff();
    return null;
  };

  const isLost: Away["isLost"] = () => {
    at = null;
    isSure = false;
  };

  const travel = createTravel({ ...teleporter, log }, whereabouts);
  const travelTo: Away["travelTo"] = async (map) => {
    goesTo = map;
    const went = await travel.goTo(map);
    if (went === "here" || went === "arrived") {
      standsOn(map);
      await autoIsOff();
      return went;
    }
    // TELEPORT is sent only from another map, whatever the Save says.
    const isNotThere = went === "stayed" && at === map;
    if (went === "elsewhere" || went === "unconfirmed" || isNotThere) {
      isLost();
    }
    if (went !== "unconfirmed") {
      goesTo = null;
    }
    return went;
  };
  const whereAmI: Away["whereAmI"] = async () => {
    const seen = await travel.whereAmI();
    if (typeof seen === "number") {
      standsOn(seen);
    }
    return seen;
  };

  const lookOn: Away["lookOn"] = async (map) => {
    const seen = await travel.isOn(map);
    if (seen === "here") {
      standsOn(map);
    }
    return seen;
  };

  const goToTown = async (): Promise<void> => {
    const went = await go(TOWN);
    if (went !== null) {
      log(
        "warn",
        went !== "stayed"
          ? `the world map does not tell whether the character is in ${mapName(TOWN)}: look for the way in there all the same`
          : `TELEPORT did not take the character to ${mapName(TOWN)}: look for the way in all the same`
      );
      await autoIsOff();
    }
  };

  try {
    try {
      if (noTrip !== null) {
        // The look for the way in can teleport too, so this comes before all.
        if (!(await isOnMap(teleporter, TOWN))) {
          throw new Error(noTrip);
        }
        standsOn(TOWN);
      }
      await teleporter.clearScreen();
      if (autoOff === "before-teleport") {
        await autoIsOff();
      }
      await work({
        map: () => at,
        go,
        travelTo,
        whereAmI,
        lookOn,
        autoIsOff,
        isLost,
        goToTown,
      });
    } catch (error) {
      if (endsHere(error)) {
        throw error;
      }
      log("error", errorMessage(error));
      if (isCovered(error)) {
        throw error;
      }
      try {
        await clearScreen();
      } catch (closing) {
        if (closing instanceof OperationCancelledError) {
          throw closing;
        }
        // What went wrong first is the reason of the Run.
        log("warn", `the panels were not closed: ${errorMessage(closing)}`);
      }
      throw error;
    }
    await clearScreen();
  } catch (error) {
    const undone = endsHere(error) ? (left?.() ?? "") : "";
    log(
      "warn",
      `${endsHere(error) ? "stopped" : "the Run ends"} with the character on ${place()}${undone === "" ? "" : `. ${undone}`}`
    );
    throw error;
  }
  log(
    "info",
    `the character stays on ${place()}${isAutoOff ? ", with AUTO off" : ""}`
  );
};
