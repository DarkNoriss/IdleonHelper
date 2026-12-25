// What Minehead keeps while the app runs and over a restart of it, one of each
// for the app.

import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { errorMessage } from "@/shared/error-message";
import type { PlayedGame } from "@/shared/minehead/played-game";
import { activeCharacterIndex } from "../../../../parsers/characters";
import {
  openSave,
  readNumber,
  readRecord,
} from "../../../../parsers/save-values";
import type { Game } from "../../../game/game";
import { type SaveSnapshot, saveHolder } from "../../../save/save-holder";
import { getState, setState } from "../../../state-hub";
import {
  type CancellationToken,
  delay,
} from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import { createAfterRestart } from "../../_shared/away/after-restart";
import {
  createSessionStore,
  type SessionStore,
} from "../../_shared/session-store";
import { refuseInGame } from "../../_shared/unfinished-game";
import { researchKeepsWayHome } from "../research/app-memory";
import { createMineheadAutoMemory } from "./auto-memory";
import { createLeftCharacter } from "./left-character";
import { savedOf } from "./minehead-account";
import { createMineheadMemory } from "./minehead-memory";
import { createStateStore } from "./state-store";
import { createUntouchedUpgrades } from "./untouched-upgrades";

export const log = (level: "info" | "warn" | "error", msg: string): void => {
  const line = `minehead: ${msg}`;
  if (level === "error") {
    logger.error(line);
  } else if (level === "warn") {
    logger.warn(line);
  } else {
    logger.log(line);
  }
};

const folder = (): string => join(Utils.paths.userData, "minehead");

export const mineheadMemory = createMineheadMemory(
  (state) => setState("minehead", state),
  createStateStore(
    () => join(folder(), "state.json"),
    (msg) => log("warn", msg)
  )
);

/** The Untouched upgrades, in `<userData>/minehead`. */
export const untouchedUpgrades = createUntouchedUpgrades(folder);

export const leftCharacter = createLeftCharacter();

/** The game's clock when it wrote a Save, in seconds. */
const clockOf = ({ save }: SaveSnapshot): number | null =>
  readNumber(readRecord(openSave(save)?.root.TimeAway)?.GlobalTime);

/** The daily tries left were seen on the Opponent tab just now. */
export const sawTries = (left: number): void => {
  const latest = saveHolder.latest();
  mineheadMemory.sawTries({
    left,
    seenAt: Date.now(),
    saveClock: latest === null ? null : clockOf(latest),
  });
};

saveHolder.onSave((snapshot) => {
  if (snapshot.fromCache) {
    return;
  }
  try {
    const root = openSave(snapshot.save)?.root;
    mineheadMemory.saveCame({
      character: root ? activeCharacterIndex(root) : null,
      clock: clockOf(snapshot),
      at: snapshot.lastUpdated ?? snapshot.receivedAt,
    });
  } catch (error) {
    log("warn", `the new Save does not read: ${errorMessage(error)}`);
  }
});

export const mineheadAfterRestart = createAfterRestart({
  memories: [{ forgetGame: mineheadMemory.gameRestarted }, leftCharacter],
  latest: saveHolder.latest,
  queue: () => getState("queue").queue,
  log,
  savedOf,
});

/** Whether a Minehead Run that was cut off kept its way home, with AUTO as it
 *  was before: a Game restart leaves AUTO alone then. */
export const mineheadKeepsWayHome = mineheadAfterRestart.keepsWayHome;

let store: SessionStore<PlayedGame> | null = null;

/** The games of the one-use modes, one file a Queue item, in
 *  `<userData>/minehead/games`. Those of Minehead Auto are in its Minehead
 *  Cycles (app-cycles.ts). */
export const playedGames = (): SessionStore<PlayedGame> =>
  (store ??= createSessionStore({ dir: join(folder(), "games") }));

export const mineheadAuto = createMineheadAutoMemory((state) =>
  setState("mineheadAuto", state)
);

/** Why Minehead Auto may not move the character now: Research took it off its
 *  map, and its next Run brings it back. null when it may. */
export const researchHasCharacter = (): string | null => {
  const research = getState("researchAuto");
  const isQueued = getState("queue").queue.some(
    ({ itemId }) => itemId === research?.sessionId
  );
  return researchKeepsWayHome() || (isQueued && research?.leftFrom != null)
    ? "Research took the character off its map and brings it back first"
    : null;
};

/** For a Script that clears the screen: throws, with no input sent, when an
 *  unfinished game stands or that cannot be told. */
export const noGameStands = (
  game: Pick<Game, "readSlots">,
  token: CancellationToken
): Promise<void> =>
  refuseInGame(
    { game, wait: (ms) => delay(ms, token), now: Date.now },
    (stands) => mineheadMemory.saw(stands, Date.now())
  );
