// The one way off the character's map and back (ADR 0055, #420). The
// active character ends on its own map with AUTO as it was, also when the work
// fails; a stop leaves everything as it is.

import { errorMessage } from "../../../../shared/error-message";
import { NO_TRIP_TEXT, openWorlds } from "../../../../shared/research/trip";
import { GAME_MAPS, townOf } from "../../../../shared/research/world-map";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { Game } from "../../../game/game";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { keepAuto, readAuto } from "../../game-nav/auto";
import { isOnMap, teleportTo, type Teleporter } from "../../game-nav/teleport";
import { GameMenuOpen } from "../../game-nav/world-map";
import { FrozenFrames } from "../back-off";
import { UnfinishedGameStands } from "../unfinished-game";
import {
  type AwayLog,
  bringBack,
  findHome,
  type Home,
  mapName,
  NEWER_SAVE_MS,
} from "./away";
import type { BackFromBefore } from "./way-home";

export type AwayDeps = {
  game: Game;
  log: AwayLog;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
  clearScreen: Teleporter["clearScreen"];
} & BackFromBefore;

/** The town `goToTown` goes to. Work there needs no teleport when the character
 *  stands in it already. */
const TOWN = townOf(7);

/** Whether the Run ends where it is: a stop, Frames that show nothing, and an
 *  unfinished Minehead game, which takes every click for its own. */
export const endsHere = (error: unknown): boolean =>
  error instanceof OperationCancelledError ||
  error instanceof FrozenFrames ||
  error instanceof UnfinishedGameStands;

/** The character while it is off its map. */
export type Away = {
  /** The map it stands on. */
  map: () => number;
  /** Teleports it one step; null once it stands on `map`, AUTO off. */
  go: (map: number) => Promise<"closed" | "stayed" | null>;
  /** Whether the game has it on `map`, by the world map. */
  isOn: (map: number) => Promise<boolean>;
  /** Takes it to the World 7 town, from whatever map it stands on; throws when
   *  it does not get there. */
  goToTown: () => Promise<void>;
  /**
   * The last thing the work says, for an Auto whose next Run comes right after
   * (#758, ADR 0116): the character stays where it stands, with AUTO off and
   * its record kept, and that Run brings it home. False when it stands where
   * the Run ends anyway: then AUTO is set back as ever. Work that fails after
   * it brings the character home all the same.
   */
  stays: (why: string) => boolean;
};

/** A character left off its own map: where it is, and how it was there. */
export type Stranded = {
  character: number;
  /** The maps it may stand on. */
  on: number[];
  /** Where it should be. */
  home: number;
  auto: "on" | "off";
  /** A Game restart came since this was written. */
  gameRestarted?: true;
};

export type Journey = {
  character: number;
  /** By the newest Save. */
  whereabouts: () => Whereabouts;
  /** Waits for a Save newer than the last; false when none came. */
  newerSave: (timeoutMs: number) => Promise<boolean>;
  /** Why there is nothing to do, asked again once the map is certain: a newer
   *  Save may have come. */
  changed?: (map: number) => string | null;
  /** What a stop leaves undone, for the log; "" for nothing. */
  left?: () => string;
  /** The character an earlier Run could not bring back: when it still stands
   *  there, this one brings it home. */
  stranded?: Stranded | null;
  /** Told while the character is off its map or its AUTO is off for the work,
   *  and null once both are as they were. */
  onStranded?: (stranded: Stranded | null) => void;
  /** Told AUTO as read before the trip, and as left once the character is back:
   *  not when the trip did not get there. */
  sawAuto?: (when: "before" | "after", auto: "on" | "off") => void;
};

/** Sets AUTO as it was before a trip that a Game restart ended. When it cannot
 *  be, the log leaves it to the player. */
const autoAfterRestart = async (
  deps: AwayDeps,
  auto: "on" | "off"
): Promise<void> => {
  try {
    if ((await readAuto(deps.game)) === auto) {
      return;
    }
    await keepAuto(deps, auto);
    deps.log("info", `AUTO was ${auto} before the Game restart: set back`);
  } catch (error) {
    if (endsHere(error)) {
      throw error;
    }
    deps.log(
      "warn",
      `AUTO was ${auto} before the Game restart and could not be set back: ${errorMessage(error)}. Turn AUTO ${auto} yourself`
    );
  }
};

/**
 * Takes the active character off its map for `work` and brings it back.
 * Returns why it goes nowhere, with no input that changes anything, or null
 * once it is back, or stays because the work said so. A failure brings it back and is thrown again. So is a game
 * menu that does not close before it has left; the way home goes on with one.
 */
export const goAway = async (
  /** Its `clearScreen` also closes the Script's own screen. */
  deps: AwayDeps,
  journey: Journey,
  work: (away: Away) => Promise<void>
): Promise<string | null> => {
  const { game, log, clearScreen } = deps;
  const { whereabouts, newerSave, stranded = null } = journey;
  /**
   * Until it stands on another map, or goes home. A character that an earlier
   * Run left is on its way home already. No TELEPORT is blind then either: the
   * world map's title says which map it is on, and which one is selected.
   */
  let isLeaving = stranded?.character !== journey.character;
  const teleporter: Teleporter = {
    ...deps,
    clearScreen: async () => {
      const isClear = await clearScreen();
      if (!isClear && isLeaving) {
        throw new GameMenuOpen(
          "the character does not leave its map: the game menu is still open"
        );
      }
      return isClear;
    },
    worlds: openWorlds(whereabouts()),
  };

  /** A stop before the character has left says where it is too. */
  const beforeLeaving = async <T>(ask: () => Promise<T>): Promise<T> => {
    try {
      return await ask();
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        const map = whereabouts().currentMap;
        log(
          "warn",
          `stopped before the character left: it is where it was, on ${map === null ? "a map the Save does not name" : mapName(map)} by the Save`
        );
      }
      throw error;
    }
  };

  /** Where an earlier Run left it: the Save may still have it at home, and no
   *  newer one is needed to see that. */
  const whereLeft = async (): Promise<Home | null> => {
    if (stranded === null || stranded.character !== journey.character) {
      return null;
    }
    for (const map of stranded.on) {
      if (await isOnMap(teleporter, map)) {
        return { map, hasPoint: Boolean(GAME_MAPS.get(map)?.point) };
      }
    }
    return null;
  };
  const found = await beforeLeaving(
    async () =>
      (await whereLeft()) ??
      (await findHome({
        teleporter,
        log,
        savedMap: () => whereabouts().currentMap,
        newerSave: async () => {
          const came = await newerSave(NEWER_SAVE_MS);
          teleporter.worlds = openWorlds(whereabouts());
          return came;
        },
      }))
  );
  if (found === null) {
    return "which map the character is on is not certain, so it could not be brought back";
  }
  const changed = journey.changed?.(found.map) ?? null;
  if (changed !== null) {
    return changed;
  }
  const isStranded =
    stranded !== null &&
    stranded.character === journey.character &&
    stranded.on.includes(found.map);
  if (stranded !== null && !isStranded) {
    // It was moved since: where it stands now is its own map.
    isLeaving = true;
    // By a hand, or by a Game restart, which also turns AUTO off (#461, #759)
    if (
      stranded.gameRestarted === true &&
      stranded.character === journey.character &&
      stranded.home === found.map
    ) {
      await beforeLeaving(() => autoAfterRestart(deps, stranded.auto));
    }
    journey.onStranded?.(null);
    deps.wayHome?.back();
  }
  if (isStranded) {
    log(
      "info",
      `an earlier Run left the character on ${mapName(found.map)}: this one brings it back to ${mapName(stranded.home)}`
    );
  }
  const { carriesTeleportBane, isInForm } = whereabouts();
  const stays =
    carriesTeleportBane || isInForm
      ? NO_TRIP_TEXT[carriesTeleportBane ? "teleport-bane" : "in-form"]
      : null;
  if (stays !== null && found.map !== TOWN) {
    return stays;
  }
  const own = isStranded ? stranded.home : found.map;
  /** Where the Run ends. */
  const end = isStranded || found.hasPoint ? own : townOf(teleporter.worlds);
  if (end !== own) {
    log(
      "warn",
      `${mapName(own)} is not a map the world map can teleport to: this Run cannot bring the character back there and ends on ${mapName(end)}`
    );
  }

  let autoNow: "on" | "off" | null = null;
  let autoBefore: "on" | "off";
  try {
    autoNow = await beforeLeaving(() => readAuto(game));
    autoBefore = isStranded ? stranded.auto : autoNow;
    log("info", `AUTO is ${autoNow} before the trip`);
    journey.sawAuto?.("before", autoNow);
  } catch (error) {
    // The record says what it was, so the way home needs no read
    if (!isStranded || !(error instanceof GameMenuOpen)) {
      throw error;
    }
    autoBefore = stranded.auto;
    log("info", `AUTO could not be told before the trip: ${error.message}`);
  }
  let at = found.map;
  /** The maps it may be on, for the log and a later Run. */
  let on = [at];
  /** From the first TELEPORT on, whether or not it was seen to work. */
  let hasLeft = isStranded;
  const nowOn = (maps: number[]): void => {
    on = maps;
    journey.onStranded?.({
      character: journey.character,
      on,
      home: end,
      auto: autoBefore,
    });
  };
  const place = (): string => on.map(mapName).join(" or ");

  const go = async (map: number): Promise<"closed" | "stayed" | null> => {
    if (stays !== null) {
      throw new Error(stays);
    }
    hasLeft = true;
    nowOn([at, map]);
    const went = await teleportTo(teleporter, map);
    if (went === "closed" || went === "stayed") {
      return went;
    }
    at = map;
    isLeaving = false;
    nowOn([at]);
    await keepAuto(deps, "off");
    return null;
  };

  let isStaying = false;
  const staysHere = (why: string): boolean => {
    if (at === end) {
      return false;
    }
    log("info", `the character stays in ${mapName(at)}: ${why}`);
    isStaying = true;
    return true;
  };

  const goToTown = async (): Promise<void> => {
    if (at !== TOWN) {
      log("info", `go to ${mapName(TOWN)}`);
      if ((await go(TOWN)) !== null) {
        throw new Error(
          `TELEPORT did not take the character to ${mapName(TOWN)}`
        );
      }
    }
  };

  deps.wayHome?.leaves({
    character: journey.character,
    map: own,
    end,
    auto: autoBefore,
    place,
  });

  const goHome = async (): Promise<void> => {
    isLeaving = false;
    await clearScreen();
    if (hasLeft) {
      nowOn(at === end ? [at] : [at, end]);
      await bringBack(teleporter, log, { to: end, from: at, auto: autoBefore });
      at = end;
      on = [at];
    }
    try {
      await keepAuto(deps, autoBefore);
    } catch (error) {
      if (!endsHere(error)) {
        log(
          "warn",
          `AUTO was ${autoBefore} before the ${isStranded ? "earlier Run" : "trip"} and could not be set back: ${errorMessage(error)}. Turn AUTO ${autoBefore} yourself`
        );
      }
      throw error;
    }
    log(
      "info",
      `AUTO ${autoNow === null ? "could not be told" : `was ${autoNow}`} before the trip, and is left ${autoBefore}${isStranded ? ", as it was before the earlier Run" : ""}`
    );
    journey.sawAuto?.("after", autoBefore);
    journey.onStranded?.(null);
    deps.wayHome?.back();
  };

  try {
    try {
      // AUTO off is to be put right too, on its own map as well.
      nowOn([at]);
      await keepAuto(deps, "off");
      await work({
        map: () => at,
        go,
        isOn: (map) => isOnMap(teleporter, map),
        goToTown,
        stays: staysHere,
      });
    } catch (error) {
      if (endsHere(error)) {
        throw error;
      }
      log(
        "error",
        `${errorMessage(error)}. Bring the character back from ${place()}`
      );
      await goHome();
      throw error;
    }
    // The record and the way home both stay as they are for the next Run.
    if (!isStaying) {
      await goHome();
    }
    return null;
  } catch (error) {
    // Neither sends more input: the log says how things were left.
    if (endsHere(error)) {
      const undone = journey.left?.() ?? "";
      log(
        "warn",
        `stopped with the character on ${place()}: its own map is ${mapName(own)}, and AUTO was ${autoBefore}${undone === "" ? "" : `. ${undone}`}`
      );
    }
    throw error;
  }
};
