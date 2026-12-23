// One visit to the Research screen (ADR 0055): the active character goes to
// the World 7 town, the desk opens the screen, the work is done there, and
// the character goes back to its map with AUTO as it was.
//
// `lenses.ts` has a way there of its own, from before this file.

import { parseResearch } from "../../../../parsers/research";
import { parseWhereabouts } from "../../../../parsers/whereabouts";
import { errorMessage } from "../../../../shared/error-message";
import type { ResearchAccount } from "../../../../shared/research/rules";
import { savedAccountOf } from "../../../../shared/research/saved-account";
import { NO_TRIP_TEXT, openWorlds } from "../../../../shared/research/trip";
import { townOf } from "../../../../shared/research/world-map";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { Game } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import { readAuto } from "../../game-nav/auto";
import { teleportTo, type Teleporter } from "../../game-nav/teleport";
import {
  type AwayLog,
  bringBack,
  findHome,
  keepAuto,
  mapName,
  NEWER_SAVE_MS,
} from "./away";
import { findDesk, isResearchOpen } from "./research-screen";

export type VisitDeps = {
  game: Game;
  save: RunSave;
  log: AwayLog;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
  /** Closes whatever panel or message is open. */
  clearScreen: () => Promise<void>;
};

const TOWN_WORLD = 7;
const OPEN_TRIES = 3;
const DESK_POLL_MS = 500;
const DESK_SHOWS_MS = 5000;

/** What a Save says of the character that would go. */
export type Visitor = {
  character: number;
  account: ResearchAccount;
  whereabouts: Whereabouts;
};

/** What the Save holds, or why it is not enough. A few milliseconds' work:
 *  only Research and the whereabouts keys are parsed. */
export const visitorOf = ({ save }: SaveSnapshot): Visitor | string => {
  const research = parseResearch(save);
  if (research === null) {
    return "the Save holds no Research";
  }
  const saved = savedAccountOf(research);
  const whereabouts = parseWhereabouts(save);
  return saved === null || whereabouts === null
    ? "the Save does not say which character is active, or where"
    : { character: saved.character, account: saved.account, whereabouts };
};

/** Opens the Research screen from the town, whatever is open there now. */
export const openResearch = async ({
  game,
  wait,
  now,
  clearScreen,
}: VisitDeps): Promise<void> => {
  const until = async <T>(look: () => Promise<T | null>): Promise<T | null> => {
    const end = now() + DESK_SHOWS_MS;
    for (;;) {
      const seen = await look();
      if (seen !== null || now() >= end) {
        return seen;
      }
      await wait(DESK_POLL_MS);
    }
  };
  for (let tries = 0; tries < OPEN_TRIES; tries++) {
    await clearScreen();
    const desk = await until(() => findDesk(game));
    if (desk === null) {
      continue;
    }
    await game.click(desk);
    if (await until(async () => ((await isResearchOpen(game)) ? true : null))) {
      return;
    }
  }
  throw new Error(
    "the Research screen did not open: its desk is not in view, or takes no click"
  );
};

/** Neither sends more input: a stop, and Frames that show nothing. */
const endsInPlace = (error: unknown): boolean =>
  error instanceof OperationCancelledError || error instanceof FrozenFrames;

/**
 * Does `work` on the open Research screen and brings the character back, also
 * when the work fails. Returns why the character stays where it is, with no
 * input that changes anything, or null when the work was done.
 */
export const visitResearch = async (
  deps: VisitDeps,
  start: { snapshot: SaveSnapshot; visitor: Visitor },
  work: () => Promise<void>
): Promise<string | null> => {
  const { game, save, log, wait, now, clearScreen } = deps;
  let { snapshot, visitor } = start;
  if (openWorlds(visitor.whereabouts) < TOWN_WORLD) {
    return "World 7 is not open to the active character";
  }
  const teleporter: Teleporter = {
    game,
    wait,
    now,
    clearScreen,
    worlds: openWorlds(visitor.whereabouts),
  };
  const home = await findHome({
    teleporter,
    log,
    savedMap: () => visitor.whereabouts.currentMap,
    newerSave: async () => {
      const newer = await save.waitForNewer(snapshot.receivedAt, {
        timeoutMs: NEWER_SAVE_MS,
      });
      const read = newer === null ? null : visitorOf(newer);
      if (
        newer === null ||
        read === null ||
        typeof read === "string" ||
        read.character !== visitor.character
      ) {
        return false;
      }
      snapshot = newer;
      visitor = read;
      teleporter.worlds = openWorlds(read.whereabouts);
      return true;
    },
  });
  if (home === null) {
    return "which map the character is on is not certain, so it could not be brought back";
  }
  const town = townOf(TOWN_WORLD);
  const { carriesTeleportBane, isInForm } = visitor.whereabouts;
  if (home.map !== town && (carriesTeleportBane || isInForm)) {
    return NO_TRIP_TEXT[carriesTeleportBane ? "teleport-bane" : "in-form"];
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

  const goHome = async (): Promise<void> => {
    await clearScreen();
    if (hasLeft) {
      place = `${mapName(at)} or ${mapName(end)}`;
      await bringBack(teleporter, log, { to: end, from: at, auto: autoBefore });
      at = end;
      place = mapName(at);
    }
    await keepAuto(deps, autoBefore);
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
      await work();
    } catch (error) {
      if (endsInPlace(error)) {
        throw error;
      }
      log("error", `${errorMessage(error)}. Bring the character back`);
      await goHome();
      throw error;
    }
    await goHome();
    return null;
  } catch (error) {
    if (endsInPlace(error)) {
      log(
        "warn",
        `stopped with the character on ${place}: its own map is ${mapName(home.map)}, and AUTO was ${autoBefore}`
      );
    }
    throw error;
  }
};
