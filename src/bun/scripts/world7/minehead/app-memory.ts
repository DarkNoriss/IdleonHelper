// What Minehead keeps while the app runs and over a restart of it, one of each
// for the app.

import { join } from "node:path";
import { Utils } from "electrobun/bun";
import type { PlayedGame } from "@/shared/minehead/played-game";
import type { Game } from "../../../game/game";
import { setState } from "../../../state-hub";
import {
  type CancellationToken,
  delay,
} from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import {
  createSessionStore,
  type SessionStore,
} from "../../_shared/session-store";
import { refuseInGame } from "../../_shared/unfinished-game";
import { createMineheadMemory } from "./minehead-memory";
import { createStopStore } from "./stop-store";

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
  createStopStore(
    () => join(folder(), "buying-stopped.json"),
    (msg) => log("warn", msg)
  )
);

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
