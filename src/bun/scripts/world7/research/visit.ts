// The one way off the character's map and back (ADR 0055, #420): the
// Observation trip, the modes on the Research screen and Research Auto all go
// by it. The active character ends on its own map with AUTO as it was, also
// when the work fails; a stop leaves everything as it is.

import { errorMessage } from "../../../../shared/error-message";
import { NO_TRIP_TEXT, openWorlds } from "../../../../shared/research/trip";
import { GAME_MAPS, townOf } from "../../../../shared/research/world-map";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { Game, Point } from "../../../game/game";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import { keepAuto, readAuto } from "../../game-nav/auto";
import { isOnMap, teleportTo, type Teleporter } from "../../game-nav/teleport";
import { Key } from "../../keys";
import {
  type AwayLog,
  bringBack,
  findHome,
  type Home,
  mapName,
  NEWER_SAVE_MS,
} from "./away";
import { clearingResearch, findDesk, isResearchOpen } from "./research-screen";
import type { BackFromBefore } from "./way-home";

export type VisitDeps = {
  game: Game;
  log: AwayLog;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
  /** Closes whatever panel or message is open. */
  clearScreen: () => Promise<void>;
} & BackFromBefore;

/** The world the Research screen is opened in. */
export const RESEARCH_WORLD = 7;
const OPEN_TRIES = 3;
const DESK_POLL_MS = 500;
const DESK_POLLS = 10;
/** From map 301, the next one, the character arrives at the town's right end,
 *  with the desk out of view: five steps showed it (seen live, #413). */
const WALK_STEPS = 10;
const WALK_STEP_MS = 1000;
/** The camera goes on after the character stands. */
const WALK_SETTLE_MS = 1500;

/** Walks left until the desk is in view; null when it never is. */
const walkToDesk = async ({
  game,
  log,
  wait,
}: VisitDeps): Promise<Point | null> => {
  log("info", "walk left: the desk is not in view");
  for (let steps = 0; steps < WALK_STEPS; steps++) {
    await game.key(Key.LEFT, { holdTime: WALK_STEP_MS });
    await wait(WALK_SETTLE_MS);
    const desk = await findDesk(game);
    if (desk !== null) {
      return desk;
    }
  }
  return null;
};

/** In the World 7 town, a click on the desk. */
const openResearch = async (deps: VisitDeps): Promise<void> => {
  const { game, wait, clearScreen } = deps;
  for (let tries = 0; tries < OPEN_TRIES; tries++) {
    await clearScreen();
    let desk = await findDesk(game);
    for (let polls = 0; desk === null && polls < DESK_POLLS; polls++) {
      await wait(DESK_POLL_MS);
      desk = await findDesk(game);
    }
    if (desk === null && tries === 0) {
      desk = await walkToDesk(deps);
    }
    if (desk === null) {
      continue;
    }
    await game.click(desk);
    for (let polls = 0; polls < DESK_POLLS; polls++) {
      await wait(DESK_POLL_MS);
      if (await isResearchOpen(game)) {
        return;
      }
    }
  }
  throw new Error(
    "the Research screen did not open: its desk is not in view, or takes no click"
  );
};

/** Whether the Run ends where it is: a stop, and Frames that show nothing. */
export const endsHere = (error: unknown): boolean =>
  error instanceof OperationCancelledError || error instanceof FrozenFrames;

/** The character while it is off its map. */
export type Away = {
  /** The map it stands on. */
  map: () => number;
  /** Teleports it one step; null once it stands on `map`, AUTO off. */
  go: (map: number) => Promise<"closed" | "stayed" | null>;
  /** Whether the game has it on `map`, by the world map. */
  isOn: (map: number) => Promise<boolean>;
  /** Opens the Research screen, from whatever map it stands on. Open already,
   *  it opens anew, so that the game counts its totals again
   *  (`CountedTotals`). */
  openResearch: () => Promise<void>;
};

/** A character left off its own map: where it is, and how it was there. */
export type Stranded = {
  character: number;
  /** The maps it may stand on. */
  on: number[];
  /** Where it should be. */
  home: number;
  auto: "on" | "off";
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
};

/**
 * Takes the active character off its map for `work` and brings it back.
 * Returns why it goes nowhere, with no input that changes anything, or null
 * once it is back. A failure brings it back and is thrown again.
 */
export const goAway = async (
  given: VisitDeps,
  journey: Journey,
  work: (away: Away) => Promise<void>
): Promise<string | null> => {
  const deps = clearingResearch(given);
  const { game, log, clearScreen } = deps;
  const { whereabouts, newerSave, stranded = null } = journey;
  const teleporter: Teleporter = {
    ...deps,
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
  if (stays !== null && found.map !== townOf(RESEARCH_WORLD)) {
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

  const autoNow = await beforeLeaving(() => readAuto(game));
  const autoBefore = isStranded ? stranded.auto : autoNow;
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
    nowOn([at]);
    await keepAuto(deps, "off");
    return null;
  };

  const toDesk = async (): Promise<void> => {
    const town = townOf(RESEARCH_WORLD);
    if (at !== town) {
      log("info", `go to ${mapName(town)}`);
      if ((await go(town)) !== null) {
        throw new Error(
          `TELEPORT did not take the character to ${mapName(town)}`
        );
      }
    }
    await openResearch(deps);
  };

  deps.wayHome?.leaves({
    character: journey.character,
    map: own,
    end,
    auto: autoBefore,
    place,
  });

  const goHome = async (): Promise<void> => {
    await clearScreen();
    if (hasLeft) {
      nowOn(at === end ? [at] : [at, end]);
      await bringBack(teleporter, log, { to: end, from: at, auto: autoBefore });
      at = end;
      on = [at];
    }
    await keepAuto(deps, autoBefore);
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
        openResearch: toDesk,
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
    await goHome();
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

/** Does `work` on the open Research screen, there and back; why it goes
 *  nowhere, or null once it is done. */
export const visitResearch = (
  deps: VisitDeps,
  journey: Journey,
  /** `reopen` opens the Research screen anew. */
  work: (reopen: () => Promise<void>) => Promise<void>
): Promise<string | null> =>
  goAway(deps, journey, async ({ openResearch: open }) => {
    await open();
    await work(open);
  });
