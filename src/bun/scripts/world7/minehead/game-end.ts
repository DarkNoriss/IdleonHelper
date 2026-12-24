// How a Minehead game ended, by the Opponent tab (ADR 0075): another Opponent
// after a win, the same one after a loss. The screen closes by itself when a
// game is over, so it is opened once more, and closed again.

import { OPPONENTS } from "@/shared/minehead/tables";
import type { Game } from "../../../game/game";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { reachState } from "../../_shared/reach-state";
import { STATION_LABEL, findTownLabel } from "../../game-nav/world-7-town";
import { isGameStanding } from "./game-screen";
import {
  BUTTON_FROM_LABEL,
  CLOSE_POINT,
  isScreenOpen,
  readTabOpponent,
} from "./opponent-tab";
import { type Tab, TAB_POINTS, tabInFront } from "./tab-numbers";

export type EndDeps = {
  game: Game;
  token: CancellationToken;
  log: (level: "info" | "warn" | "error", msg: string) => void;
  wait: (ms: number) => Promise<void>;
  now: () => number;
};

/** What the Opponent tab says of a game, or why it does not. */
export type GameResult = "won" | "lost" | { why: string };

const CLOSES_MS = 10_000;
export const TAB_READS_MS = 3000;
const POLL_MS = 150;

export const until = async <T>(
  { wait, now }: EndDeps,
  forMs: number,
  ask: () => Promise<T>,
  isDone: (answer: T) => boolean
): Promise<T> => {
  const deadline = now() + forMs;
  for (;;) {
    const isLast = now() >= deadline;
    const answer = await ask();
    if (isDone(answer) || isLast) {
      return answer;
    }
    await wait(POLL_MS);
  }
};

/** Opens the screen from the town; a reason when it does not open.
 *  @param walks - Whether to look for the button at both sides: a character
 *   that just came to the town can stand far from it. */
export const openScreen = async (
  deps: EndDeps,
  walks = false
): Promise<string | null> => {
  const { game, token, log } = deps;
  if (await isScreenOpen(game)) {
    return null;
  }
  const label = await findTownLabel(game, token, log, { walks });
  if (typeof label === "string") {
    return label;
  }
  const { answer } = await reachState(deps, {
    read: async () =>
      (await isScreenOpen(game))
        ? "open"
        : (await game.look(STATION_LABEL)).length > 0
          ? "town"
          : null,
    isThere: (state) => state === "open",
    from: "town",
    click: {
      x: label.x + BUTTON_FROM_LABEL.x,
      y: label.y + BUTTON_FROM_LABEL.y,
    },
    options: { holdTime: 80 },
  });
  return answer === "there"
    ? null
    : "the Minehead screen did not open by a click on its button";
};

const readOpponent = async (deps: EndDeps): Promise<number | null> => {
  const read = () =>
    until(
      deps,
      TAB_READS_MS,
      () => readTabOpponent(deps.game),
      (opponent) => opponent !== null
    );
  const first = await read();
  if (first !== null || !(await isScreenOpen(deps.game))) {
    return first;
  }
  // Another tab may be in front
  await deps.game.click(TAB_POINTS.opponents, { holdTime: 80 });
  return read();
};

/** Brings a tab of the open screen to the front; false when it does not come. */
export const bringTab = async (deps: EndDeps, tab: Tab): Promise<boolean> => {
  const { answer } = await reachState(deps, {
    read: () => tabInFront(deps.game),
    isThere: (inFront) => inFront === tab,
    click: TAB_POINTS[tab],
    options: { holdTime: 80 },
  });
  return answer === "there";
};

/** Closes it by its X; a warning when it stays. */
export const closeScreen = async (deps: EndDeps): Promise<void> => {
  const { answer } = await reachState(deps, {
    read: async () => ((await isScreenOpen(deps.game)) ? "open" : "closed"),
    isThere: (state) => state === "closed",
    click: CLOSE_POINT,
    options: { holdTime: 80 },
  });
  if (answer !== "there") {
    deps.log("warn", "the Minehead screen did not close by its X");
  }
};

/**
 * Whether a game that is over was won, by the Opponent tab.
 * @param opponent - The one it was played against, by its index.
 * @param look - Reads what else is wanted, with the tab in front.
 * @returns why it cannot be told, else "won" or "lost".
 */
export const confirmEnd = async (
  deps: EndDeps,
  opponent: number,
  look: () => Promise<void> = async () => {}
): Promise<GameResult> => {
  const why = await reopenAfterGame(deps);
  if (why !== null) {
    return { why };
  }
  const next = await readOpponent(deps);
  await look();
  await closeScreen(deps);
  return endByOpponent(opponent, next);
};

/** Opens the screen again once that of the game has closed; a reason when that
 *  fails. */
export const reopenAfterGame = async (
  deps: EndDeps
): Promise<string | null> => {
  const stands = await until(
    deps,
    CLOSES_MS,
    () => isGameStanding(deps.game),
    (answer) => answer === false
  );
  return stands === false
    ? openScreen(deps)
    : "the screen of the game did not close";
};

/** What the Opponent on the tab, `next`, says of a game against `opponent`. */
export const endByOpponent = (
  opponent: number,
  next: number | null
): GameResult => {
  if (next === null) {
    return { why: "the HP on the Opponent tab does not read" };
  }
  if (next === opponent) {
    return opponent === OPPONENTS.length - 1
      ? { why: "it was the last Opponent, who stays also after a win" }
      : "lost";
  }
  return next === opponent + 1
    ? "won"
    : {
        why: `the Opponent tab shows Opponent ${next + 1}, and the game was against Opponent ${opponent + 1}`,
      };
};
