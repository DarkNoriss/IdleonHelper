// What Minehead keeps while the app runs and over a restart of it, one of each
// for the app.

import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { errorMessage } from "@/shared/error-message";
import type { PlayedGame } from "@/shared/minehead/played-game";
import { activeCharacterIndex } from "../../../../parsers/characters";
import { openSave } from "../../../../parsers/save-values";
import type { Game } from "../../../game/game";
import { clockOf } from "../../../save/game-clock";
import { saveHolder } from "../../../save/save-holder";
import { getState, setState } from "../../../state-hub";
import {
  type CancellationToken,
  delay,
} from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import { runContext } from "../../../utils/run-context";
import { createAfterRestart } from "../../_shared/away/after-restart";
import {
  createKeptStranded,
  LEFT_CHARACTER_FILE,
} from "../../_shared/away/kept-stranded";
import { createLeftCharacter } from "../../_shared/away/left-character";
import {
  createSessionStore,
  type SessionStore,
} from "../../_shared/session-store";
import { refuseInGame } from "../../_shared/unfinished-game";
import { createMineheadAutoMemory } from "./auto-memory";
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

/** In `<userData>/minehead` too. */
export const leftCharacter = createLeftCharacter(
  createKeptStranded({ file: () => join(folder(), LEFT_CHARACTER_FILE), log }),
  () => runContext.getStore()?.runId ?? ""
);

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
  // The way home is marked, not forgotten (ADR 0110)
  memories: [
    { forgetGame: mineheadMemory.gameRestarted },
    { forgetGame: leftCharacter.gameRestarted },
  ],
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
