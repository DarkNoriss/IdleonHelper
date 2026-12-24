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
import { parseWhereabouts } from "../../../../parsers/whereabouts";
import type { Whereabouts } from "../../../../types/whereabouts";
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
import { createMineheadMemory } from "./minehead-memory";
import { createStateStore } from "./state-store";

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

/** The character in play and where it is by a Save, or why it is not known. */
export const savedOf = ({
  save,
}: SaveSnapshot): { character: number; whereabouts: Whereabouts } | string => {
  const root = openSave(save)?.root;
  const character = root ? activeCharacterIndex(root) : null;
  const whereabouts = parseWhereabouts(save);
  return character === null || whereabouts === null
    ? "the Save does not say which character is active, or where"
    : { character, whereabouts };
};

export const mineheadAfterRestart = createAfterRestart({
  memories: [{ forgetGame: mineheadMemory.gameRestarted }],
  latest: saveHolder.latest,
  queue: () => getState("queue").queue,
  log,
  savedOf,
});

/** Whether a Minehead Run that was cut off kept its way home, with AUTO as it
 *  was before: a Game restart leaves AUTO alone then. */
export const mineheadKeepsWayHome = mineheadAfterRestart.keepsWayHome;

let store: SessionStore<PlayedGame> | null = null;

/** The games played, one file a Queue item, in `<userData>/minehead/sessions`. */
export const playedGames = (): SessionStore<PlayedGame> =>
  (store ??= createSessionStore({ dir: join(folder(), "sessions") }));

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
