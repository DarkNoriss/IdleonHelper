// The `finish` mode (#568): an unfinished Minehead game is taken over where it
// stands and played to its end, and nothing more. No START, no buy.

import { errorMessage } from "@/shared/error-message";
import type { PlayedGame } from "@/shared/minehead/played-game";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { lookForGame } from "../../_shared/unfinished-game";
import { LAVA_MESSAGE, lavaMessageX } from "../../game-nav/lava-message";
import { confirmEnd, type EndDeps, type GameResult } from "./game-end";
import { createGamePlayer, type GameEnd, type GamePlayer } from "./game-player";
import type { MineheadAccountNow } from "./minehead-account";
import type { MineheadMemory } from "./minehead-memory";
import type { GamePlanning } from "./planning-thread";
import { readTriesLeft } from "./tab-numbers";

export type FinishDeps = EndDeps & {
  memory: MineheadMemory;
  /** From the latest Save, or why it is not enough. */
  account: () => MineheadAccountNow | string;
  /** Asked for only when a game stands. */
  planning: () => GamePlanning;
  /** Keeps what was played; never throws. */
  keep: (played: PlayedGame) => void;
  keepFrame: (why: string) => Promise<void>;
  /** The daily tries left, as the Opponent tab shows them now. */
  sawTries: (left: number) => void;
};

/** Clear of ATTACK, which the X overlaps. */
const LAVA_CLICK_Y = 50;
const LAVA_SETTLES_MS = 300;

/** Whether a game stands. A Lava message over ATTACK hides that: it is closed,
 *  as the panel of a game was seen under it or nothing could be told. */
const doesGameStand = async (deps: FinishDeps): Promise<boolean | null> => {
  const { game, log, wait } = deps;
  const stands = await lookForGame(deps);
  if (stands !== null) {
    return stands;
  }
  const [lava] = await game.look(LAVA_MESSAGE);
  if (lava === undefined) {
    return null;
  }
  log("info", "close the message from Lava: it hides whether a game stands");
  const { x, y } = lavaMessageX(lava.point);
  await game.click({ x, y: Math.min(y, LAVA_CLICK_Y) });
  await wait(LAVA_SETTLES_MS);
  return lookForGame(deps);
};

const SEEN: Record<GameEnd, string> = {
  won: "won",
  lost: "lost",
  closed: "over, and its end was not seen",
};

/** Plays the game that stands to its end; does nothing when none does. */
export const finishGame = async (deps: FinishDeps): Promise<void> => {
  const { log, memory, now } = deps;
  const stands = await doesGameStand(deps);
  if (stands === null) {
    throw new Error(
      "it cannot be told whether a Minehead game stands, so nothing was done"
    );
  }
  memory.saw(stands, now());
  if (!stands) {
    log("info", "no game stands: there is nothing to finish");
    return;
  }
  const account = deps.account();
  if (typeof account === "string") {
    throw new Error(
      `a Minehead game stands, and it is not played on: ${account}`
    );
  }
  log("info", "a Minehead game stands: play it to its end");
  const player = createGamePlayer(
    { ...deps, planning: deps.planning() },
    account
  );
  await playToEnd(deps, player, () =>
    confirmEnd(deps, player.opponent(), async () => {
      const left = await readTriesLeft(deps.game);
      if (left !== null) {
        deps.sawTries(left);
      }
    })
  );
};

/**
 * Plays the game that stands to its end and keeps what was played, whatever
 * ends the Run.
 * @param confirm - Asks the Opponent tab how it ended.
 * @returns how, by the tab; null when that did not tell.
 */
export const playToEnd = async (
  deps: Pick<FinishDeps, "log" | "memory" | "now" | "keep" | "keepFrame">,
  player: GamePlayer,
  confirm: (end: GameEnd) => Promise<GameResult>
): Promise<"won" | "lost" | null> => {
  const { log, memory, now, keep, keepFrame } = deps;
  let played: PlayedGame | null = null;
  try {
    let end: GameEnd;
    try {
      end = await player.toEnd();
    } catch (error) {
      played = player.played();
      const unfinished = memory.stillStands(now());
      const state =
        unfinished?.hp == null
          ? ""
          : `, with ${Math.round(unfinished.hp).toLocaleString("en-US")} HP and ${unfinished.lives} lives left`;
      log(
        "warn",
        `${error instanceof OperationCancelledError ? "stopped" : errorMessage(error)}: the Minehead game stands unfinished${state}. No other Script can work until it is played to its end`
      );
      throw error;
    }
    memory.forgetGame();
    played = player.played();
    log("info", `the game is ${SEEN[end]}: look at the Opponent tab`);
    const confirmed = await confirm(end);
    if (typeof confirmed === "string") {
      if (played !== null) {
        played = { ...played, result: confirmed, confirmed: true };
      }
      const isOther = end !== "closed" && end !== confirmed;
      log(
        isOther ? "warn" : "info",
        `the Minehead game against Opponent ${player.opponent() + 1} was ${confirmed}, by the Opponent tab${isOther ? `; on the screen it had looked ${end}` : ""}`
      );
      return confirmed;
    }
    log(
      "warn",
      `the Minehead game is ${SEEN[end]}, and the Opponent tab did not confirm it: ${confirmed.why}`
    );
    await keepFrame("end-unconfirmed");
    return null;
  } finally {
    if (played !== null) {
      keep(played);
    }
  }
};
