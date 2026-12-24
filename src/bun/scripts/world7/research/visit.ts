// A visit to the Research screen (ADR 0055): the active character goes to the
// World 7 town, does its work there and is brought back with AUTO as it was.
// The `shapes` mode uses it (#415). `there-and-back.ts` does the same for the
// `buy` mode and `lenses.ts` for its own: they are not one yet.

import { errorMessage } from "../../../../shared/error-message";
import { NO_TRIP_TEXT, openWorlds } from "../../../../shared/research/trip";
import { townOf } from "../../../../shared/research/world-map";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { Game, Point } from "../../../game/game";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import { readAuto } from "../../game-nav/auto";
import { teleportTo, type Teleporter } from "../../game-nav/teleport";
import { Key } from "../../keys";
import {
  type AwayLog,
  bringBack,
  findHome,
  keepAuto,
  mapName,
  NEWER_SAVE_MS,
} from "./away";
import { findDesk, isResearchOpen } from "./research-screen";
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
const endsHere = (error: unknown): boolean =>
  error instanceof OperationCancelledError || error instanceof FrozenFrames;

/**
 * Does `work` on the open Research screen. A failure brings the character back
 * and is thrown again; a stop leaves everything as it is and logs what that
 * is. Goes nowhere, with the reason, when the way back is not certain.
 */
export const visitResearch = async (
  deps: VisitDeps,
  {
    character,
    whereabouts,
    newerSave,
    nothingDone,
    left,
    work,
  }: {
    /** The active character's number. */
    character: number;
    /** By the newest Save. */
    whereabouts: () => Whereabouts;
    /** Waits for a Save newer than the last; false when none came. */
    newerSave: (timeoutMs: number) => Promise<boolean>;
    /** Starts the line that says why the Run did nothing. */
    nothingDone: string;
    /** What a stop leaves undone, for the log; "" for nothing. */
    left: () => string;
    /** `reopen` opens the Research screen anew, so that the game counts its
     *  totals again (`CountedTotals`). */
    work: (reopen: () => Promise<void>) => Promise<void>;
  }
): Promise<void> => {
  const { game, log, clearScreen } = deps;
  const teleporter: Teleporter = {
    ...deps,
    worlds: openWorlds(whereabouts()),
  };
  const home = await findHome({
    teleporter,
    log,
    savedMap: () => deps.broughtTo ?? whereabouts().currentMap,
    newerSave: async () => {
      const came = await newerSave(NEWER_SAVE_MS);
      teleporter.worlds = openWorlds(whereabouts());
      return came;
    },
  });
  if (home === null) {
    log(
      "warn",
      `${nothingDone}: which map the character is on is not certain, so it could not be brought back`
    );
    return;
  }
  const town = townOf(RESEARCH_WORLD);
  const { carriesTeleportBane, isInForm } = whereabouts();
  if (home.map !== town && (carriesTeleportBane || isInForm)) {
    log(
      "warn",
      `${nothingDone}: ${NO_TRIP_TEXT[carriesTeleportBane ? "teleport-bane" : "in-form"]}`
    );
    return;
  }
  /** Where the Run ends. */
  const end = home.hasPoint ? home.map : town;
  if (!home.hasPoint) {
    log(
      "warn",
      `${mapName(home.map)} is not a map the world map can teleport to: the character ends in ${mapName(end)}`
    );
  }

  const autoBefore = await readAuto(game);
  let at = home.map;
  /** For the log, also while it is between two maps. */
  let place = mapName(at);
  /** From the first TELEPORT on, whether or not it was seen to work. */
  let hasLeft = false;

  deps.wayHome?.leaves({
    character,
    map: home.map,
    end,
    auto: autoBefore,
    place: () => place,
  });

  const goHome = async (): Promise<void> => {
    await clearScreen();
    if (hasLeft) {
      place = `${mapName(at)} or ${mapName(end)}`;
      await bringBack(teleporter, log, { to: end, from: at, auto: autoBefore });
      at = end;
      place = mapName(at);
    }
    await keepAuto(deps, autoBefore);
    deps.wayHome?.back();
  };

  try {
    try {
      await keepAuto(deps, "off");
      if (at !== town) {
        log("info", `go to ${mapName(town)}`);
        place = `${mapName(at)} or ${mapName(town)}`;
        hasLeft = true;
        const went = await teleportTo(teleporter, town);
        if (went === "closed" || went === "stayed") {
          throw new Error(
            `TELEPORT did not take the character to ${mapName(town)}`
          );
        }
        at = town;
        place = mapName(at);
        await keepAuto(deps, "off");
      }
      await openResearch(deps);
      await work(() => openResearch(deps));
    } catch (error) {
      if (endsHere(error)) {
        throw error;
      }
      log("error", `${errorMessage(error)}. Bring the character back`);
      await goHome();
      throw error;
    }
    await goHome();
  } catch (error) {
    if (endsHere(error)) {
      const undone = left();
      log(
        "warn",
        `stopped with the character on ${place}: its own map is ${mapName(home.map)}, and AUTO was ${autoBefore}${undone === "" ? "" : `. ${undone}`}`
      );
    }
    throw error;
  }
};
