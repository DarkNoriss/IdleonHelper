// The way to the Research screen and back (ADR 0055): the active character goes to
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
import type { Game, Point, Targets } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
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

export type AwayDeps = {
  game: Game;
  save: RunSave;
  log: AwayLog;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
  /** Closes whatever panel or message is open. */
  clearScreen: () => Promise<void>;
} & BackFromBefore;

const TOWN_WORLD = 7;
const OPEN_TRIES = 3;
const DESK_POLL_MS = 500;
const DESK_SHOWS_MS = 5000;
/** From map 301, the next one, the character arrives at the town's right end,
 *  with the desk out of view: five steps showed it (seen live, #413). */
const WALK_STEPS = 10;
const WALK_STEP_MS = 1000;
/** The camera goes on after the character stands. */
const WALK_SETTLE_MS = 1500;

/** What a Save says of the character that would go. */
export type SavedCharacter = {
  character: number;
  account: ResearchAccount;
  whereabouts: Whereabouts;
};

/** What the Save holds, or why it is not enough. A few milliseconds' work:
 *  only Research and the whereabouts keys are parsed. */
export const savedCharacterOf = ({
  save,
}: SaveSnapshot): SavedCharacter | string => {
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

/** Walks left until the desk is in view; null when it never is. */
const walkToDesk = async ({
  game,
  log,
  wait,
}: AwayDeps): Promise<Point | null> => {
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

/** Opens the Research screen from the town, whatever is open there now. */
export const openResearch = async (deps: AwayDeps): Promise<void> => {
  const { game, clearScreen } = deps;
  const soon = {
    look: ((target: Targets) =>
      game.waitFor(target, {
        timeoutMs: DESK_SHOWS_MS,
        intervalMs: DESK_POLL_MS,
      })) as Game["look"],
  };
  for (let tries = 0; tries < OPEN_TRIES; tries++) {
    await clearScreen();
    const desk =
      (await findDesk(soon)) ?? (tries === 0 ? await walkToDesk(deps) : null);
    if (desk === null) {
      continue;
    }
    await game.click(desk);
    if (await isResearchOpen(soon)) {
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

/** Waits for a Save with other game data. The app can receive an old one again,
 *  or build it again from the same data; one from the cache has no known age
 *  (#408, #411). */
const waitForNewData = async (
  { save, now }: AwayDeps,
  old: SaveSnapshot
): Promise<SaveSnapshot | null> => {
  const deadline = now() + NEWER_SAVE_MS;
  for (let since = old.receivedAt; now() < deadline;) {
    const newer = await save.waitForNewer(since, {
      timeoutMs: deadline - now(),
    });
    if (newer === null) {
      return null;
    }
    // About 1 ms for a real Save.
    if (!newer.fromCache && !Bun.deepEquals(newer.save.data, old.save.data)) {
      return newer;
    }
    since = newer.receivedAt;
  }
  return null;
};

/**
 * Does `work` on the open Research screen and brings the character back, also
 * when the work fails. Returns why the character stays where it is, with no
 * input that changes anything, or null when the work was done.
 */
export const onResearchScreen = async (
  deps: AwayDeps,
  start: { snapshot: SaveSnapshot; character: SavedCharacter },
  work: () => Promise<void>
): Promise<string | null> => {
  const { game, log, wait, now, clearScreen } = deps;
  let { snapshot, character } = start;
  if (openWorlds(character.whereabouts) < TOWN_WORLD) {
    return "World 7 is not open to the active character";
  }
  const teleporter: Teleporter = {
    game,
    wait,
    now,
    clearScreen,
    worlds: openWorlds(character.whereabouts),
  };
  const home = await findHome({
    teleporter,
    log,
    savedMap: () => deps.broughtTo ?? character.whereabouts.currentMap,
    newerSave: async () => {
      const newer = await waitForNewData(deps, snapshot);
      const read = newer === null ? null : savedCharacterOf(newer);
      if (
        newer === null ||
        read === null ||
        typeof read === "string" ||
        read.character !== character.character
      ) {
        return false;
      }
      snapshot = newer;
      character = read;
      teleporter.worlds = openWorlds(read.whereabouts);
      return true;
    },
  });
  if (home === null) {
    return "which map the character is on is not certain, so it could not be brought back";
  }
  const town = townOf(TOWN_WORLD);
  const { carriesTeleportBane, isInForm } = character.whereabouts;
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

  deps.wayHome?.leaves({
    character: character.character,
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
